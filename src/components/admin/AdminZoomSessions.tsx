import { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, RefreshCw, Video } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage, type Tr } from "@/contexts/LanguageContext";

interface ZoomSessionRow {
  id: string;
  title: string;
  starts_at: string;
  duration_minutes: number;
  join_url: string;
  student_phone: string | null;
  tutor_phone: string | null;
  reminder_1h_sent_at: string | null;
}

interface CreatedSession {
  title: string;
  join_url: string;
  password: string | null;
  starts_at: string;
}

const MIN_DURATION = 15;
const MAX_DURATION = 300;

async function copy(text: string, label: string, tr: Tr) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(tr(`تم نسخ ${label}`, `Copied ${label}`));
  } catch {
    toast.error(
      tr(
        "تعذر النسخ. انسخ الرابط يدويًا.",
        "Couldn't copy. Copy the link by hand.",
      ),
    );
  }
}

/** "86464099384" -> "864 6409 9384", the way Zoom prints meeting IDs. */
function formatMeetingId(url: string): string | null {
  const d = /\/j\/(\d{9,12})/.exec(url)?.[1];
  if (!d) return null;
  if (d.length === 11) return `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return d;
}

/** The same invitation the WhatsApp messages carry (_shared/zoom.ts meetingInvite). */
function invitation(c: CreatedSession): string {
  const when = new Date(c.starts_at).toLocaleString("ar-EG", {
    timeZone: "Africa/Cairo",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const id = formatMeetingId(c.join_url);
  return [
    "محاضرة من أستاذي",
    "",
    `الموضوع: ${c.title}`,
    `الموعد: ${when} بتوقيت القاهرة`,
    "",
    "رابط الاجتماع على Zoom:",
    c.join_url,
    "",
    ...(id ? [`Meeting ID: ${id}`] : []),
    ...(c.password ? [`Passcode: ${c.password}`] : []),
    "",
    "الدخول بيفتح قبل الموعد بـ 5 دقايق.",
  ].join("\n");
}

const cairo = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo",
    dateStyle: "medium",
    timeStyle: "short",
  });

async function invoke(body: Record<string, unknown>, tr: Tr) {
  const { data, error } = await supabase.functions.invoke(
    "admin-zoom-session",
    { body },
  );
  if (error) {
    let message = tr("تعذر تنفيذ الطلب", "The request failed");
    const ctx = (error as { context?: Response }).context;
    if (ctx) {
      try {
        const b = (await ctx.json()) as { error?: string };
        if (b?.error) message = b.error;
      } catch {
        // keep the generic message
      }
    }
    throw new Error(message);
  }
  return data;
}

/**
 * Standalone Zoom session: no student/tutor account, just a scheduled,
 * cloud-recorded meeting with WhatsApp links to the numbers entered here.
 * The tutor and students get the same meeting invitation (no host link: it
 * fails on a device signed in to another Zoom account); joining opens a few
 * minutes before the start.
 */
export default function AdminZoomSessions() {
  const { tr, lang } = useLanguage();
  const [form, setForm] = useState({
    title: "",
    date: "",
    time: "",
    duration: "60",
    studentPhone: "",
    tutorPhone: "",
    note: "",
    sendWhatsapp: true,
  });
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedSession | null>(null);
  const [rows, setRows] = useState<ZoomSessionRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("zoom_sessions")
      .select(
        "id, title, starts_at, duration_minutes, join_url, student_phone, tutor_phone, reminder_1h_sent_at",
      )
      .gte("starts_at", new Date(Date.now() - 3 * 3600 * 1000).toISOString())
      .order("starts_at", { ascending: true })
      .limit(30);
    if (error)
      toast.error(
        tr("تعذر تحميل جلسات Zoom:", "Couldn't load Zoom sessions: ") +
          error.message,
      );
    setRows((data as ZoomSessionRow[]) || []);
    setLoading(false);
  }, [tr]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<typeof form>) =>
    setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    if (form.title.trim().length < 2)
      return toast.error(tr("اكتب عنوان المحاضرة", "Enter the lecture title"));
    if (!form.date || !form.time)
      return toast.error(tr("حدد التاريخ والوقت", "Pick the date and time"));
    const duration = Number(form.duration);
    if (
      !Number.isInteger(duration) ||
      duration < MIN_DURATION ||
      duration > MAX_DURATION
    )
      return toast.error(
        tr(
          `المدة لازم تكون من ${MIN_DURATION} لـ ${MAX_DURATION} دقيقة`,
          `Duration must be ${MIN_DURATION}-${MAX_DURATION} minutes`,
        ),
      );
    setCreating(true);
    try {
      const result = (await invoke(
        {
          action: "create",
          title: form.title.trim(),
          date: form.date,
          time: form.time,
          durationMinutes: duration,
          studentPhone: form.studentPhone || undefined,
          tutorPhone: form.tutorPhone || undefined,
          note: form.note.trim() || undefined,
          sendWhatsapp: form.sendWhatsapp,
        },
        tr,
      )) as CreatedSession & { whatsappErrors?: string[] };
      setCreated({ ...result, title: form.title.trim() });
      if (result.whatsappErrors?.length)
        toast.error(
          tr(
            "اتعملت الجلسة، بس الواتساب ما اتبعتش:",
            "Session created, but WhatsApp wasn't sent: ",
          ) + result.whatsappErrors.join(" — "),
          { duration: 12000 },
        );
      else
        toast.success(
          form.sendWhatsapp
            ? tr(
                "اتعملت الجلسة واتبعتت الروابط واتساب",
                "Session created and links sent on WhatsApp",
              )
            : tr("اتعملت الجلسة", "Session created"),
        );
      setForm((f) => ({ ...f, title: "", note: "" }));
      void load();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setCreating(false);
  };

  return (
    <div className="card-base p-6 space-y-5">
      <div className="flex items-center gap-2">
        <Video size={18} className="text-primary" />
        <h3 className="font-extrabold text-lg">
          {tr("جلسة Zoom مستقلة", "Standalone Zoom session")}
        </h3>
      </div>
      <p className="text-xs text-muted-foreground -mt-3">
        {tr(
          "محاضرة مجدولة ومتسجّلة تلقائيًا على السحابة، من غير ربط بحساب طالب أو مدرس. المدرس والطلاب بيدخلوا بنفس رابط الاجتماع، والدخول بيفتح قبل الموعد بـ 5 دقايق.",
          "A scheduled lecture recorded automatically to the cloud, not linked to a student or tutor account. The tutor and students join with the same meeting link; joining opens 5 minutes before the start.",
        )}
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <input
          value={form.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder={tr(
            "عنوان المحاضرة (مثال: فيزياء — مراجعة نهائية)",
            "Lecture title (e.g. Physics — final review)",
          )}
          className="input-base !py-2.5 text-sm md:col-span-2"
          maxLength={200}
        />
        <div className="grid grid-cols-3 gap-2 md:col-span-2">
          <label className="space-y-1">
            <span className="text-xs font-bold text-muted-foreground">
              {tr("تاريخ المحاضرة", "Lecture date")}
            </span>
            <input
              type="date"
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
              className="input-base !py-2.5 text-sm w-full"
              dir="ltr"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-muted-foreground">
              {tr("ساعة بداية المحاضرة", "Start time")}
            </span>
            <input
              type="time"
              value={form.time}
              onChange={(e) => set({ time: e.target.value })}
              className="input-base !py-2.5 text-sm w-full"
              dir="ltr"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-muted-foreground">
              {tr("مدة المحاضرة (بالدقائق)", "Duration (minutes)")}
            </span>
            <div className="relative">
              <input
                type="number"
                min={MIN_DURATION}
                max={MAX_DURATION}
                step={5}
                value={form.duration}
                onChange={(e) => set({ duration: e.target.value })}
                className="input-base !py-2.5 text-sm w-full pe-14"
                dir="ltr"
                inputMode="numeric"
              />
              <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                {tr("دقيقة", "min")}
              </span>
            </div>
          </label>
        </div>
        <input
          value={form.studentPhone}
          onChange={(e) => set({ studentPhone: e.target.value })}
          placeholder={tr(
            "واتساب الطالب بالكود الدولي (مثال: 2010...)",
            "Student WhatsApp with country code (e.g. 2010...)",
          )}
          className="input-base !py-2.5 text-sm"
          dir="ltr"
          inputMode="tel"
        />
        <input
          value={form.tutorPhone}
          onChange={(e) => set({ tutorPhone: e.target.value })}
          placeholder={tr(
            "واتساب المدرس بالكود الدولي",
            "Tutor WhatsApp with country code",
          )}
          className="input-base !py-2.5 text-sm"
          dir="ltr"
          inputMode="tel"
        />
        <input
          value={form.note}
          onChange={(e) => set({ note: e.target.value })}
          placeholder={tr("ملاحظات (اختياري)", "Notes (optional)")}
          className="input-base !py-2.5 text-sm md:col-span-2"
          maxLength={500}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {tr(
          "الوقت بتوقيت القاهرة. التذكيرات بتتبعت لوحدها: قبل المحاضرة بساعة ووقت بدايتها.",
          "Times are in Cairo time. Reminders go out automatically: an hour before and at the start.",
        )}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.sendWhatsapp}
            onChange={(e) => set({ sendWhatsapp: e.target.checked })}
          />
          {tr("ابعت الروابط واتساب دلوقتي", "Send the links on WhatsApp now")}
        </label>
        <button
          disabled={creating}
          onClick={() => void submit()}
          className="btn-primary !py-2.5 text-sm flex items-center gap-2 disabled:opacity-50"
        >
          {creating ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Video size={14} />
          )}
          {tr("إنشاء الجلسة", "Create session")}
        </button>
      </div>

      {created && (
        <div className="rounded-xl bg-secondary/60 p-3 space-y-2 text-xs">
          <div className="font-bold">
            {tr("موعدها:", "Starts:")} {cairo(created.starts_at, lang)}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold whitespace-nowrap">
              {tr("رابط الاجتماع:", "Meeting link:")}
            </span>
            <span className="truncate flex-1" dir="ltr">
              {created.join_url}
            </span>
            <button
              onClick={() =>
                void copy(
                  created.join_url,
                  tr("رابط الاجتماع", "meeting link"),
                  tr,
                )
              }
              className="font-bold text-primary flex items-center gap-1"
            >
              <Copy size={12} /> {tr("نسخ", "Copy")}
            </button>
          </div>
          {created.password && (
            <div className="flex items-center gap-2">
              <span className="font-bold whitespace-nowrap">
                {tr("كود الدخول (Passcode):", "Passcode:")}
              </span>
              <span className="flex-1 font-mono" dir="ltr">
                {created.password}
              </span>
              <button
                onClick={() =>
                  void copy(created.password!, tr("كود الدخول", "passcode"), tr)
                }
                className="font-bold text-primary flex items-center gap-1"
              >
                <Copy size={12} /> {tr("نسخ", "Copy")}
              </button>
            </div>
          )}
          <button
            onClick={() =>
              void copy(
                invitation(created),
                tr("الدعوة كاملة", "the full invitation"),
                tr,
              )
            }
            className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-1.5"
          >
            <Copy size={12} />{" "}
            {tr(
              "نسخ الدعوة (للمدرس والطلاب)",
              "Copy invitation (tutor and students)",
            )}
          </button>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-bold text-sm">
            {tr("الجلسات القادمة", "Upcoming sessions")}
          </h4>
          <button
            onClick={() => void load()}
            className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
          >
            <RefreshCw size={12} /> {tr("تحديث", "Refresh")}
          </button>
        </div>
        {loading ? (
          <div className="flex justify-center py-4">
            <Loader2 className="animate-spin text-primary" size={20} />
          </div>
        ) : rows.length === 0 ? (
          <p className="text-muted-foreground text-sm text-center py-4">
            {tr("لا توجد جلسات قادمة", "No upcoming sessions")}
          </p>
        ) : (
          <div className="space-y-2">
            {rows.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-border p-3 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div>
                  <div className="font-bold">{r.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {cairo(r.starts_at, lang)} · {r.duration_minutes}{" "}
                    {tr("دقيقة", "min")}
                    {r.reminder_1h_sent_at
                      ? tr("· اتبعت التذكير", " · reminder sent")
                      : ""}
                  </div>
                  <div className="text-[11px] text-muted-foreground" dir="ltr">
                    {[r.student_phone, r.tutor_phone]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    onClick={() =>
                      void copy(
                        r.join_url,
                        tr("رابط الاجتماع", "meeting link"),
                        tr,
                      )
                    }
                    className="font-bold text-primary flex items-center gap-1"
                  >
                    <Copy size={12} /> {tr("رابط الاجتماع", "Meeting link")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
