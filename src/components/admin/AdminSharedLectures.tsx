import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Copy,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage, type Tr } from "@/contexts/LanguageContext";
import { newShareCode, newShareSlug, toEmbedUrl } from "@/lib/lectureEmbed";

interface LectureRow {
  id: string;
  title: string;
  description: string | null;
  video_url: string;
  is_active: boolean;
  created_at: string;
}

interface ShareRow {
  id: string;
  lecture_id: string;
  slug: string;
  code: string;
  label: string | null;
  single_use: boolean;
  bound_at: string | null;
  is_active: boolean;
  created_at: string;
}

type Draft = {
  id?: string;
  title: string;
  description: string;
  video_url: string;
  is_active: boolean;
};

const EMPTY: Draft = {
  title: "",
  description: "",
  video_url: "",
  is_active: true,
};

const shareUrl = (slug: string) =>
  `${typeof window === "undefined" ? "https://ostaze.com" : window.location.origin}/l/${slug}`;

const shareMessage = (title: string, s: ShareRow) =>
  [
    `محاضرة مسجلة من أستاذي: ${title}`,
    "",
    "رابط المحاضرة:",
    shareUrl(s.slug),
    "",
    `كود الدخول: ${s.code}`,
    ...(s.single_use
      ? ["", "الرابط ده ليك انت بس، وبيشتغل على أول جهاز يفتحه."]
      : []),
  ].join("\n");

async function copy(text: string, tr: Tr) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(tr("تم النسخ", "Copied"));
  } catch {
    toast.error(
      tr("تعذر النسخ، انسخ يدويًا.", "Couldn't copy. Copy it by hand."),
    );
  }
}

const fmt = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo",
    dateStyle: "medium",
    timeStyle: "short",
  });

// Recorded lectures hosted outside the site, shared by link + code (/l/<slug>).
// Each share has its own link and code; leads land in the Leads tab.
export default function AdminSharedLectures() {
  const { tr, lang } = useLanguage();
  const [lectures, setLectures] = useState<LectureRow[]>([]);
  const [shares, setShares] = useState<ShareRow[]>([]);
  const [leadCounts, setLeadCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState<LectureRow | null>(null);
  const [shareLabel, setShareLabel] = useState("");
  const [singleUse, setSingleUse] = useState(false);
  const [created, setCreated] = useState<ShareRow | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [l, s, leads] = await Promise.all([
      supabase
        .from("shared_lectures")
        .select("id, title, description, video_url, is_active, created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("lecture_shares")
        .select(
          "id, lecture_id, slug, code, label, single_use, bound_at, is_active, created_at",
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("lecture_leads")
        .select("share_id")
        .eq("result", "ok")
        .limit(10000),
    ]);
    setLoading(false);
    const err = l.error ?? s.error ?? leads.error;
    if (err) {
      toast.error(err.message);
      return;
    }
    setLectures(l.data ?? []);
    setShares(s.data ?? []);
    const counts: Record<string, number> = {};
    for (const r of leads.data ?? [])
      if (r.share_id) counts[r.share_id] = (counts[r.share_id] ?? 0) + 1;
    setLeadCounts(counts);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sharesBy = useMemo(() => {
    const m: Record<string, ShareRow[]> = {};
    for (const s of shares) (m[s.lecture_id] ??= []).push(s);
    return m;
  }, [shares]);

  const saveLecture = async () => {
    if (!draft || saving) return;
    const title = draft.title.trim();
    const video_url = draft.video_url.trim();
    if (title.length < 2) {
      toast.error(tr("اكتب عنوان المحاضرة.", "Enter the lecture title."));
      return;
    }
    if (!/^https:\/\//.test(video_url)) {
      toast.error(
        tr(
          "رابط الفيديو لازم يبدأ بـ https://",
          "The video link must start with https://",
        ),
      );
      return;
    }
    setSaving(true);
    const row = {
      title,
      description: draft.description.trim() || null,
      video_url,
      is_active: draft.is_active,
    };
    const { error } = draft.id
      ? await supabase.from("shared_lectures").update(row).eq("id", draft.id)
      : await supabase.from("shared_lectures").insert(row);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(tr("اتحفظت المحاضرة", "Lecture saved"));
    setDraft(null);
    void load();
  };

  const deleteLecture = async (l: LectureRow) => {
    if (
      !window.confirm(
        tr(
          `مسح "${l.title}" وكل روابطها؟ الـ Leads بتفضل محفوظة.`,
          `Delete "${l.title}" and all its links? Leads are kept.`,
        ),
      )
    )
      return;
    const { error } = await supabase
      .from("shared_lectures")
      .delete()
      .eq("id", l.id);
    if (error) toast.error(error.message);
    else void load();
  };

  const createShare = async () => {
    if (!sharing || saving) return;
    setSaving(true);
    // A clash on the random slug is practically impossible; retry once anyway.
    for (let attempt = 0; attempt < 2; attempt++) {
      const { data, error } = await supabase
        .from("lecture_shares")
        .insert({
          lecture_id: sharing.id,
          slug: newShareSlug(),
          code: newShareCode(),
          label: shareLabel.trim() || null,
          single_use: singleUse,
        })
        .select(
          "id, lecture_id, slug, code, label, single_use, bound_at, is_active, created_at",
        )
        .single();
      if (!error && data) {
        setCreated(data);
        setSaving(false);
        void load();
        return;
      }
      if (error?.code !== "23505") {
        toast.error(error?.message ?? "Error");
        break;
      }
    }
    setSaving(false);
  };

  const updateShare = async (
    s: ShareRow,
    patch: { is_active?: boolean; bound_device_hash?: null; bound_at?: null },
  ) => {
    const { error } = await supabase
      .from("lecture_shares")
      .update(patch)
      .eq("id", s.id);
    if (error) toast.error(error.message);
    else void load();
  };

  const closeShareDialog = () => {
    setSharing(null);
    setCreated(null);
    setShareLabel("");
    setSingleUse(false);
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-extrabold">
            {tr("محاضرات مسجلة برابط وكود", "Recorded lectures by link + code")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {tr(
              "كل مشاركة بتعمل رابط وكود جداد. الطالب لازم يكتب اسمه وموبايله وإيميله علشان يفتح المحاضرة.",
              "Each share makes a new link and code. Students must leave name, phone and email to open the lecture.",
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void load()}
            className="btn-ghost text-sm inline-flex items-center gap-2"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            {tr("تحديث", "Refresh")}
          </button>
          <button
            onClick={() => setDraft({ ...EMPTY })}
            className="btn-primary text-sm inline-flex items-center gap-2"
          >
            <Plus size={16} /> {tr("محاضرة جديدة", "New lecture")}
          </button>
        </div>
      </div>

      {loading && lectures.length === 0 ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="animate-spin text-primary" />
        </div>
      ) : lectures.length === 0 ? (
        <div className="card-base p-8 text-center text-muted-foreground">
          {tr(
            'مفيش محاضرات لسه. اضغط "محاضرة جديدة" وحط رابط الفيديو (Google Drive أو YouTube أو Vimeo).',
            'No lectures yet. Click "New lecture" and paste the video link (Google Drive, YouTube or Vimeo).',
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {lectures.map((l) => {
            const list = sharesBy[l.id] ?? [];
            const leads = list.reduce((n, s) => n + (leadCounts[s.id] ?? 0), 0);
            const expanded = openId === l.id;
            return (
              <div key={l.id} className="card-base p-4">
                <div className="flex items-start gap-3 flex-wrap">
                  <div className="flex-1 min-w-[220px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold">{l.title}</h3>
                      {!l.is_active && (
                        <span className="text-xs rounded-full bg-muted px-2 py-0.5">
                          {tr("موقوفة", "Off")}
                        </span>
                      )}
                      {!toEmbedUrl(l.video_url) && (
                        <span className="text-xs rounded-full bg-warning/15 text-warning px-2 py-0.5">
                          {tr("بتفتح في تاب جديد", "Opens in a new tab")}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {tr(
                        `${list.length} رابط · ${leads} دخول ناجح`,
                        `${list.length} links · ${leads} successful opens`,
                      )}
                    </p>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <button
                      onClick={() => setSharing(l)}
                      disabled={!l.is_active}
                      className="btn-primary text-sm inline-flex items-center gap-2 disabled:opacity-50"
                    >
                      <Share2 size={16} /> {tr("مشاركة", "Share")}
                    </button>
                    <button
                      onClick={() => setOpenId(expanded ? null : l.id)}
                      className="btn-ghost text-sm"
                    >
                      {expanded
                        ? tr("إخفاء الروابط", "Hide links")
                        : tr("الروابط", "Links")}
                    </button>
                    <button
                      aria-label={tr("تعديل", "Edit")}
                      onClick={() =>
                        setDraft({
                          id: l.id,
                          title: l.title,
                          description: l.description ?? "",
                          video_url: l.video_url,
                          is_active: l.is_active,
                        })
                      }
                      className="btn-ghost text-sm"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      aria-label={tr("مسح", "Delete")}
                      onClick={() => void deleteLecture(l)}
                      className="btn-ghost text-sm text-destructive"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-4 overflow-x-auto">
                    {list.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        {tr("مفيش روابط لسه.", "No links yet.")}
                      </p>
                    ) : (
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-muted-foreground text-xs text-start">
                            <th className="text-start py-2">
                              {tr("الاسم", "Label")}
                            </th>
                            <th className="text-start">
                              {tr("الكود", "Code")}
                            </th>
                            <th className="text-start">
                              {tr("النوع", "Type")}
                            </th>
                            <th className="text-start">Leads</th>
                            <th className="text-start">
                              {tr("اتعمل", "Created")}
                            </th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((s) => (
                            <tr key={s.id} className="border-t">
                              <td className="py-2">
                                {s.label || (
                                  <span className="text-muted-foreground">
                                    —
                                  </span>
                                )}
                                {!s.is_active && (
                                  <span className="ms-2 text-xs rounded-full bg-muted px-2 py-0.5">
                                    {tr("موقوف", "Off")}
                                  </span>
                                )}
                              </td>
                              <td dir="ltr" className="font-mono">
                                {s.code}
                              </td>
                              <td>
                                {s.single_use ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Lock size={12} />
                                    {s.bound_at
                                      ? tr(
                                          "لشخص واحد (اتفتح)",
                                          "One person (opened)",
                                        )
                                      : tr("لشخص واحد", "One person")}
                                  </span>
                                ) : (
                                  tr("عام", "Open")
                                )}
                              </td>
                              <td>{leadCounts[s.id] ?? 0}</td>
                              <td className="whitespace-nowrap">
                                {fmt(s.created_at, lang)}
                              </td>
                              <td>
                                <div className="flex gap-1 justify-end">
                                  <button
                                    title={tr("نسخ الرسالة", "Copy message")}
                                    onClick={() =>
                                      void copy(shareMessage(l.title, s), tr)
                                    }
                                    className="btn-ghost p-2"
                                  >
                                    <Copy size={14} />
                                  </button>
                                  {s.single_use && s.bound_at && (
                                    <button
                                      title={tr(
                                        "إعادة فتح لجهاز جديد",
                                        "Reopen for a new device",
                                      )}
                                      onClick={() =>
                                        void updateShare(s, {
                                          bound_device_hash: null,
                                          bound_at: null,
                                        })
                                      }
                                      className="btn-ghost p-2"
                                    >
                                      <RotateCcw size={14} />
                                    </button>
                                  )}
                                  <button
                                    onClick={() =>
                                      void updateShare(s, {
                                        is_active: !s.is_active,
                                      })
                                    }
                                    className="btn-ghost text-xs px-2"
                                  >
                                    {s.is_active
                                      ? tr("إيقاف", "Turn off")
                                      : tr("تشغيل", "Turn on")}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / edit lecture */}
      {draft && (
        <div className="fixed inset-0 z-[90] bg-foreground/55 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-card rounded-3xl p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-extrabold">
                  {draft.id
                    ? tr("تعديل المحاضرة", "Edit lecture")
                    : tr("محاضرة جديدة", "New lecture")}
                </h3>
                <button
                  onClick={() => setDraft(null)}
                  className="btn-ghost p-2"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-3">
                <label className="block">
                  <span className="block text-sm font-bold mb-1">
                    {tr("العنوان", "Title")}
                  </span>
                  <input
                    className="input-base"
                    maxLength={200}
                    value={draft.title}
                    onChange={(e) =>
                      setDraft({ ...draft, title: e.target.value })
                    }
                  />
                </label>
                <label className="block">
                  <span className="block text-sm font-bold mb-1">
                    {tr("رابط الفيديو", "Video link")}
                  </span>
                  <input
                    className="input-base"
                    dir="ltr"
                    placeholder="https://drive.google.com/file/d/…/view"
                    value={draft.video_url}
                    onChange={(e) =>
                      setDraft({ ...draft, video_url: e.target.value })
                    }
                  />
                  <span className="block text-xs text-muted-foreground mt-1">
                    {draft.video_url && !toEmbedUrl(draft.video_url.trim())
                      ? tr(
                          "الرابط ده مش هيشتغل جوه الموقع، هيفتح في تاب جديد.",
                          "This link can't play inside the site; it will open in a new tab.",
                        )
                      : tr(
                          'Google Drive: خلي مشاركة الملف "أي حد معاه الرابط" (Anyone with the link).',
                          'Google Drive: set the file\'s sharing to "Anyone with the link".',
                        )}
                  </span>
                </label>
                <label className="block">
                  <span className="block text-sm font-bold mb-1">
                    {tr("وصف (اختياري)", "Description (optional)")}
                  </span>
                  <textarea
                    className="input-base min-h-[80px]"
                    maxLength={2000}
                    value={draft.description}
                    onChange={(e) =>
                      setDraft({ ...draft, description: e.target.value })
                    }
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.is_active}
                    onChange={(e) =>
                      setDraft({ ...draft, is_active: e.target.checked })
                    }
                  />
                  {tr(
                    "شغالة (لو اتقفلت كل روابطها بتقف)",
                    "Active (turning off stops all its links)",
                  )}
                </label>
              </div>
              <button
                onClick={() => void saveLecture()}
                disabled={saving}
                className="btn-primary w-full mt-5 inline-flex items-center justify-center gap-2"
              >
                {saving && <Loader2 size={16} className="animate-spin" />}
                {tr("حفظ", "Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share: new link + code */}
      {sharing && (
        <div className="fixed inset-0 z-[90] bg-foreground/55 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-card rounded-3xl p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-lg font-extrabold">
                  {tr("مشاركة المحاضرة", "Share lecture")}
                </h3>
                <button
                  onClick={closeShareDialog}
                  className="btn-ghost p-2"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="text-sm text-primary font-bold mb-4">
                {sharing.title}
              </p>

              {created ? (
                <div className="space-y-3">
                  <div className="rounded-2xl border p-3">
                    <div className="text-xs text-muted-foreground mb-1">
                      {tr("الرابط", "Link")}
                    </div>
                    <div className="flex items-center gap-2">
                      <Link2 size={16} className="text-primary shrink-0" />
                      <span dir="ltr" className="flex-1 break-all text-sm">
                        {shareUrl(created.slug)}
                      </span>
                      <button
                        onClick={() => void copy(shareUrl(created.slug), tr)}
                        className="btn-ghost p-2"
                        aria-label={tr("نسخ الرابط", "Copy link")}
                      >
                        <Copy size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="rounded-2xl border p-3 text-center">
                    <div className="text-xs text-muted-foreground mb-1">
                      {tr("الكود", "Code")}
                    </div>
                    <div
                      dir="ltr"
                      className="text-3xl font-black tracking-[0.4em]"
                    >
                      {created.code}
                    </div>
                  </div>
                  <pre className="rounded-2xl bg-muted p-3 text-sm whitespace-pre-wrap font-sans">
                    {shareMessage(sharing.title, created)}
                  </pre>
                  <button
                    onClick={() =>
                      void copy(shareMessage(sharing.title, created), tr)
                    }
                    className="btn-primary w-full inline-flex items-center justify-center gap-2"
                  >
                    <Copy size={16} />{" "}
                    {tr("نسخ الرسالة كاملة", "Copy the full message")}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="block">
                    <span className="block text-sm font-bold mb-1">
                      {tr("اسم للرابط (اختياري)", "Link label (optional)")}
                    </span>
                    <input
                      className="input-base"
                      maxLength={120}
                      placeholder={tr(
                        "مثلاً: جروب فيسبوك هندسة",
                        "e.g. Engineering Facebook group",
                      )}
                      value={shareLabel}
                      onChange={(e) => setShareLabel(e.target.value)}
                    />
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={singleUse}
                      onChange={(e) => setSingleUse(e.target.checked)}
                    />
                    <span>
                      <b>{tr("لشخص واحد", "One person only")}</b>
                      <span className="block text-xs text-muted-foreground">
                        {tr(
                          "الرابط يشتغل على أول جهاز يفتحه بس. لو الطالب غيّر جهازه تقدر تعيد فتحه من جدول الروابط.",
                          "Works only on the first device that opens it. If the student changes device, reopen it from the links table.",
                        )}
                      </span>
                    </span>
                  </label>
                  <button
                    onClick={() => void createShare()}
                    disabled={saving}
                    className="btn-primary w-full inline-flex items-center justify-center gap-2"
                  >
                    {saving && <Loader2 size={16} className="animate-spin" />}
                    {tr("اعمل رابط وكود", "Create link + code")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
