import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";

type Subject = {
  id: string;
  name_en: string;
  name_ar: string;
  sort_order: number;
};
type Course = {
  id: string;
  title: string;
  title_ar: string | null;
  subject_id: string;
  board: string;
  price_egp: number;
  start_date: string | null;
  teacher_id: string | null;
  topics: string[];
  is_published: boolean;
  sort_order: number;
};
type Tutor = { user_id: string; name: string; verified: boolean };

const BOARDS = ["Cambridge", "Edexcel", "Oxford AQA"];
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

const emptyCourse = (subjectId: string): Course => ({
  id: "",
  title: "",
  title_ar: "",
  subject_id: subjectId,
  board: "Cambridge",
  price_egp: 0,
  start_date: null,
  teacher_id: null,
  topics: [],
  is_published: true,
  sort_order: 0,
});

export default function AdminIgcse() {
  const { lang } = useLanguage();
  const ar = lang === "ar";
  const L = (a: string, e: string) => (ar ? a : e);
  const [view, setView] = useState<"courses" | "teachers" | "subjects">(
    "courses",
  );
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{ c: Course; isNew: boolean } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const [s, c, tp] = await Promise.all([
      supabase.from("igcse_subjects").select("*").order("sort_order"),
      supabase.from("igcse_courses").select("*").order("sort_order"),
      supabase.from("teacher_profiles").select("user_id, verified"),
    ]);
    if (s.error || c.error) toast.error(s.error?.message || c.error?.message);
    setSubjects((s.data ?? []) as Subject[]);
    setCourses(
      ((c.data ?? []) as Course[]).map((x) => ({
        ...x,
        price_egp: Number(x.price_egp),
      })),
    );
    const ids = (tp.data ?? []).map((t) => t.user_id);
    let names = new Map<string, string>();
    if (ids.length) {
      const { data: profs } = await supabase.rpc("get_public_profiles", {
        _user_ids: ids,
      });
      names = new Map(
        (profs ?? []).map((p) => [
          p.user_id,
          (ar ? p.full_name || p.full_name_en : p.full_name_en || p.full_name) ||
            p.user_id.slice(0, 8),
        ]),
      );
    }
    setTutors(
      (tp.data ?? [])
        .map((t) => ({
          user_id: t.user_id,
          verified: !!t.verified,
          name: names.get(t.user_id) ?? t.user_id.slice(0, 8),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
    setLoading(false);
  }, [ar]);

  useEffect(() => {
    void load();
  }, [load]);

  const subjectById = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects],
  );
  const tutorById = useMemo(
    () => new Map(tutors.map((t) => [t.user_id, t])),
    [tutors],
  );

  const saveCourse = async () => {
    if (!editing) return;
    const c = editing.c;
    const id = editing.isNew ? slugify(c.id || c.title) : c.id;
    if (!c.title.trim() || !id || !c.subject_id) {
      toast.error(L("العنوان والمادة مطلوبان", "Title and subject are required"));
      return;
    }
    setSaving(true);
    const row = {
      id,
      title: c.title.trim(),
      title_ar: c.title_ar?.trim() || null,
      subject_id: c.subject_id,
      board: c.board,
      price_egp: Math.max(0, Number(c.price_egp) || 0),
      start_date: c.start_date || null,
      teacher_id: c.teacher_id || null,
      topics: c.topics.map((t) => t.trim()).filter(Boolean),
      is_published: c.is_published,
      sort_order: Number(c.sort_order) || 0,
    };
    const { error } = editing.isNew
      ? await supabase.from("igcse_courses").insert(row)
      : await supabase.from("igcse_courses").update(row).eq("id", id);
    setSaving(false);
    if (error) {
      toast.error(
        error.code === "23505"
          ? L("يوجد كورس بنفس الرابط", "A course with this link already exists")
          : error.message,
      );
      return;
    }
    toast.success(L("تم الحفظ", "Saved"));
    setEditing(null);
    void load();
  };

  const patchCourse = async (id: string, patch: Partial<Course>) => {
    const { error } = await supabase
      .from("igcse_courses")
      .update(patch)
      .eq("id", id);
    if (error) toast.error(error.message);
    else setCourses((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const deleteCourse = async (c: Course) => {
    if (!confirm(L(`حذف "${c.title}"؟`, `Delete "${c.title}"?`))) return;
    const { error } = await supabase.from("igcse_courses").delete().eq("id", c.id);
    if (error) toast.error(error.message);
    else setCourses((cs) => cs.filter((x) => x.id !== c.id));
  };

  // ---- subjects
  const [newSubj, setNewSubj] = useState({ name_en: "", name_ar: "" });
  const addSubject = async () => {
    if (!newSubj.name_en.trim() || !newSubj.name_ar.trim()) return;
    const { error } = await supabase.from("igcse_subjects").insert({
      name_en: newSubj.name_en.trim(),
      name_ar: newSubj.name_ar.trim(),
      sort_order: subjects.length + 1,
    });
    if (error) return toast.error(error.message);
    setNewSubj({ name_en: "", name_ar: "" });
    void load();
  };
  const updateSubject = async (s: Subject) => {
    const { error } = await supabase
      .from("igcse_subjects")
      .update({ name_en: s.name_en, name_ar: s.name_ar })
      .eq("id", s.id);
    if (error) toast.error(error.message);
    else toast.success(L("تم الحفظ", "Saved"));
  };
  const deleteSubject = async (s: Subject) => {
    if (courses.some((c) => c.subject_id === s.id)) {
      toast.error(
        L(
          "لا يمكن حذف مادة مرتبطة بكورسات",
          "Can't delete a subject that has courses",
        ),
      );
      return;
    }
    if (!confirm(L(`حذف "${s.name_ar}"؟`, `Delete "${s.name_en}"?`))) return;
    const { error } = await supabase.from("igcse_subjects").delete().eq("id", s.id);
    if (error) toast.error(error.message);
    else void load();
  };

  const filtered = courses.filter((c) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    const s = subjectById.get(c.subject_id);
    return [c.title, c.title_ar, s?.name_en, s?.name_ar, c.board]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  if (loading)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="animate-spin text-primary" size={28} />
      </div>
    );

  const tabs = [
    { k: "courses" as const, icon: BookOpen, label: L("الكورسات", "Courses"), n: courses.length },
    { k: "teachers" as const, icon: Users, label: L("المعلمون", "Tutors"), n: tutors.length },
    { k: "subjects" as const, icon: Layers, label: L("المواد", "Subjects"), n: subjects.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black">
            {L("لوحة تحكم IGCSE", "IGCSE control panel")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {L(
              "أضف وعدّل الكورسات والمواد، واربط كل كورس بمعلم مسجّل في الموقع.",
              "Add and edit courses and subjects, and assign each course to a registered tutor.",
            )}
          </p>
        </div>
        <a href="/igcse" target="_blank" rel="noopener" className="btn-outline">
          {L("عرض الصفحة", "View page")}
        </a>
      </div>

      <div className="flex gap-2 flex-wrap" role="tablist">
        {tabs.map(({ k, icon: Icon, label, n }) => (
          <button
            key={k}
            role="tab"
            aria-selected={view === k}
            onClick={() => setView(k)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold border-2 transition ${view === k ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary"}`}
          >
            <Icon size={16} /> {label}
            <span className="text-xs opacity-75">({n})</span>
          </button>
        ))}
      </div>

      {view === "courses" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="input-base flex-1 min-w-[12rem]"
              placeholder={L("ابحث عن كورس...", "Search courses...")}
            />
            <button
              onClick={() =>
                setEditing({ c: emptyCourse(subjects[0]?.id ?? ""), isNew: true })
              }
              className="btn-primary inline-flex items-center gap-1.5"
            >
              <Plus size={16} /> {L("كورس جديد", "New course")}
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border-2 border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-start">
                <tr>
                  <th className="p-3 text-start">{L("الكورس", "Course")}</th>
                  <th className="p-3 text-start">{L("المادة", "Subject")}</th>
                  <th className="p-3 text-start">{L("المعلم", "Tutor")}</th>
                  <th className="p-3 text-start">{L("السعر (ج.م)", "Price (EGP)")}</th>
                  <th className="p-3 text-start">{L("الإجراءات", "Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((c) => {
                  const s = subjectById.get(c.subject_id);
                  return (
                    <tr key={c.id} className={c.is_published ? "" : "opacity-60"}>
                      <td className="p-3">
                        <span className="font-bold block">{c.title}</span>
                        <span className="text-xs text-muted-foreground">
                          {c.board}
                          {!c.is_published && ` · ${L("مخفي", "Hidden")}`}
                        </span>
                      </td>
                      <td className="p-3">{ar ? s?.name_ar : s?.name_en}</td>
                      <td className="p-3">
                        <select
                          aria-label={L("المعلم", "Tutor")}
                          value={c.teacher_id ?? ""}
                          onChange={(e) =>
                            void patchCourse(c.id, {
                              teacher_id: e.target.value || null,
                            })
                          }
                          className="input-base !py-1.5 text-xs max-w-[12rem]"
                        >
                          <option value="">{L("— بدون معلم —", "— No tutor —")}</option>
                          {tutors.map((t) => (
                            <option key={t.user_id} value={t.user_id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3 font-bold">
                        {c.price_egp.toLocaleString("en-US")}
                      </td>
                      <td className="p-3">
                        <div className="flex gap-1">
                          <button
                            onClick={() => setEditing({ c: { ...c }, isNew: false })}
                            className="p-2 rounded-lg hover:bg-muted"
                            aria-label={L("تعديل", "Edit")}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() =>
                              void patchCourse(c.id, { is_published: !c.is_published })
                            }
                            className="p-2 rounded-lg hover:bg-muted"
                            aria-label={c.is_published ? L("إخفاء", "Hide") : L("إظهار", "Show")}
                          >
                            {c.is_published ? <Eye size={15} /> : <EyeOff size={15} />}
                          </button>
                          <button
                            onClick={() => void deleteCourse(c)}
                            className="p-2 rounded-lg hover:bg-destructive/10 text-destructive"
                            aria-label={L("حذف", "Delete")}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {view === "teachers" && (
        <div className="grid md:grid-cols-2 gap-4">
          {tutors.length === 0 && (
            <p className="text-muted-foreground">
              {L("لا يوجد معلمون مسجلون بعد.", "No registered tutors yet.")}
            </p>
          )}
          {tutors.map((t) => {
            const mine = courses.filter((c) => c.teacher_id === t.user_id);
            const others = courses.filter((c) => c.teacher_id !== t.user_id);
            return (
              <div key={t.user_id} className="card-base p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold">{t.name}</h3>
                  {!t.verified && (
                    <span className="text-xs bg-muted rounded-full px-2 py-0.5">
                      {L("غير موثّق", "Not verified")}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {mine.length === 0 && (
                    <span className="text-xs text-muted-foreground">
                      {L("لا توجد كورسات IGCSE", "No IGCSE courses")}
                    </span>
                  )}
                  {mine.map((c) => (
                    <span
                      key={c.id}
                      className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 text-primary text-xs font-bold px-3 py-1.5"
                    >
                      {c.title}
                      <button
                        onClick={() => void patchCourse(c.id, { teacher_id: null })}
                        aria-label={L(`إزالة ${c.title}`, `Remove ${c.title}`)}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
                <select
                  aria-label={L("إضافة كورس للمعلم", "Add course to tutor")}
                  value=""
                  onChange={(e) =>
                    e.target.value &&
                    void patchCourse(e.target.value, { teacher_id: t.user_id })
                  }
                  className="input-base text-sm"
                >
                  <option value="">{L("+ إضافة كورس لهذا المعلم", "+ Add a course to this tutor")}</option>
                  {others.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                      {c.teacher_id
                        ? ` (${tutorById.get(c.teacher_id)?.name ?? ""})`
                        : ""}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      )}

      {view === "subjects" && (
        <div className="space-y-3 max-w-2xl">
          {subjects.map((s, i) => (
            <div key={s.id} className="grid grid-cols-[1fr_1fr_auto_auto] gap-2 items-center">
              <input
                className="input-base"
                value={s.name_ar}
                aria-label={L("الاسم بالعربية", "Arabic name")}
                onChange={(e) =>
                  setSubjects((ss) =>
                    ss.map((x, j) => (j === i ? { ...x, name_ar: e.target.value } : x)),
                  )
                }
              />
              <input
                dir="ltr"
                className="input-base"
                value={s.name_en}
                aria-label={L("الاسم بالإنجليزية", "English name")}
                onChange={(e) =>
                  setSubjects((ss) =>
                    ss.map((x, j) => (j === i ? { ...x, name_en: e.target.value } : x)),
                  )
                }
              />
              <button onClick={() => void updateSubject(s)} className="btn-outline">
                {L("حفظ", "Save")}
              </button>
              <button
                onClick={() => void deleteSubject(s)}
                className="p-2 rounded-lg hover:bg-destructive/10 text-destructive"
                aria-label={L("حذف", "Delete")}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 pt-3 border-t-2 border-border">
            <input
              className="input-base"
              placeholder={L("مادة جديدة (عربي)", "New subject (Arabic)")}
              value={newSubj.name_ar}
              onChange={(e) => setNewSubj((n) => ({ ...n, name_ar: e.target.value }))}
            />
            <input
              dir="ltr"
              className="input-base"
              placeholder="New subject (English)"
              value={newSubj.name_en}
              onChange={(e) => setNewSubj((n) => ({ ...n, name_en: e.target.value }))}
            />
            <button onClick={() => void addSubject()} className="btn-primary inline-flex items-center gap-1">
              <Plus size={15} /> {L("إضافة", "Add")}
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4"
          onClick={() => setEditing(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-card text-card-foreground rounded-2xl border-2 border-border w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black">
                {editing.isNew ? L("كورس جديد", "New course") : L("تعديل الكورس", "Edit course")}
              </h3>
              <button onClick={() => setEditing(null)} aria-label={L("إغلاق", "Close")}>
                <X size={18} />
              </button>
            </div>
            {(() => {
              const c = editing.c;
              const set = (p: Partial<Course>) =>
                setEditing((e) => (e ? { ...e, c: { ...e.c, ...p } } : e));
              return (
                <div className="grid gap-3">
                  <label className="text-sm font-bold">
                    {L("العنوان (إنجليزي)", "Title (English)")}
                    <input dir="ltr" className="input-base mt-1" value={c.title} onChange={(e) => set({ title: e.target.value })} />
                  </label>
                  <label className="text-sm font-bold">
                    {L("العنوان (عربي، اختياري)", "Title (Arabic, optional)")}
                    <input className="input-base mt-1" value={c.title_ar ?? ""} onChange={(e) => set({ title_ar: e.target.value })} />
                  </label>
                  {editing.isNew && (
                    <label className="text-sm font-bold">
                      {L("رابط الكورس", "Course link")}
                      <input
                        dir="ltr"
                        className="input-base mt-1"
                        placeholder={slugify(c.title) || "physics-ol-cambridge"}
                        value={c.id}
                        onChange={(e) => set({ id: slugify(e.target.value) })}
                      />
                      <span className="text-xs text-muted-foreground font-normal" dir="ltr">
                        /igcse/{slugify(c.id || c.title)}
                      </span>
                    </label>
                  )}
                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className="text-sm font-bold">
                      {L("المادة", "Subject")}
                      <select className="input-base mt-1" value={c.subject_id} onChange={(e) => set({ subject_id: e.target.value })}>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>{ar ? s.name_ar : s.name_en}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm font-bold">
                      {L("المنهج", "Exam board")}
                      <select className="input-base mt-1" value={c.board} onChange={(e) => set({ board: e.target.value })}>
                        {BOARDS.map((b) => (<option key={b}>{b}</option>))}
                      </select>
                    </label>
                    <label className="text-sm font-bold">
                      {L("السعر بالجنيه", "Price (EGP)")}
                      <input type="number" min={0} className="input-base mt-1" value={c.price_egp} onChange={(e) => set({ price_egp: Number(e.target.value) })} />
                    </label>
                    <label className="text-sm font-bold">
                      {L("تاريخ البدء", "Start date")}
                      <input type="date" className="input-base mt-1" value={c.start_date ?? ""} onChange={(e) => set({ start_date: e.target.value || null })} />
                    </label>
                  </div>
                  <label className="text-sm font-bold">
                    {L("المعلم", "Tutor")}
                    <select className="input-base mt-1" value={c.teacher_id ?? ""} onChange={(e) => set({ teacher_id: e.target.value || null })}>
                      <option value="">{L("— بدون معلم —", "— No tutor —")}</option>
                      {tutors.map((t) => (<option key={t.user_id} value={t.user_id}>{t.name}</option>))}
                    </select>
                  </label>
                  <div className="text-sm font-bold space-y-2">
                    <span>{L("محتوى الكورس (الحصص)", "Course outline (classes)")}</span>
                    {c.topics.map((tp, i) => (
                      <div key={i} className="flex gap-2">
                        <input
                          className="input-base"
                          value={tp}
                          aria-label={`${L("الحصة", "Class")} ${i + 1}`}
                          onChange={(e) => set({ topics: c.topics.map((x, j) => (j === i ? e.target.value : x)) })}
                        />
                        <button type="button" onClick={() => set({ topics: c.topics.filter((_, j) => j !== i) })} className="p-2 text-destructive" aria-label={L("حذف", "Delete")}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                    <button type="button" onClick={() => set({ topics: [...c.topics, ""] })} className="btn-outline inline-flex items-center gap-1 text-xs">
                      <Plus size={14} /> {L("إضافة حصة", "Add class")}
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-sm font-bold">
                    <input type="checkbox" checked={c.is_published} onChange={(e) => set({ is_published: e.target.checked })} />
                    {L("ظاهر للزوار", "Visible to visitors")}
                  </label>
                  <div className="flex justify-end gap-2 pt-2">
                    <button onClick={() => setEditing(null)} className="btn-outline">{L("إلغاء", "Cancel")}</button>
                    <button onClick={() => void saveCourse()} disabled={saving} className="btn-primary inline-flex items-center gap-1.5">
                      {saving && <Loader2 size={15} className="animate-spin" />} {L("حفظ", "Save")}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
