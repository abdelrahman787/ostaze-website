import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { tutorFileBucket } from "@/lib/tutorFiles";
import { copyApplicantPhotoToAvatar } from "@/lib/avatarUpload";

import { toast } from "sonner";
import {
  Loader2,
  Search,
  UserPlus,
  Mail,
  Phone,
  ExternalLink,
  X,
  RefreshCw,
  Check,
  Copy,
  FileDown,
} from "lucide-react";
import { motion } from "framer-motion";
import { useLanguage } from "@/contexts/LanguageContext";
import { functionErrorMessage } from "@/lib/functionError";

interface TutorApplication {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  nationality: string | null;
  country: string | null;
  city: string | null;
  specialization: string | null;
  university: string | null;
  degree: string | null;
  experience: string | null;
  teach_lang: string | null;
  courses: string | null;
  recorded_before: string | null;
  quiet_place: string | null;
  tools: string[] | null;
  device: string | null;
  microphone: string | null;
  cv_link: string | null;
  cv_file_path: string | null;
  demo_link: string | null;
  demo_file_path: string | null;
  photo_file_path: string | null;
  use_photo_as_avatar: boolean | null;
  status: string;
  admin_notes: string | null;
  created_at: string;
}

const STATUSES: Record<
  string,
  { label: { ar: string; en: string }; cls: string }
> = {
  new: { label: { ar: "جديد", en: "New" }, cls: "bg-warning/10 text-warning" },
  reviewed: {
    label: { ar: "تمت المراجعة", en: "Reviewed" },
    cls: "bg-primary/10 text-primary",
  },
  accepted: {
    label: { ar: "مقبول", en: "Accepted" },
    cls: "bg-success/10 text-success",
  },
  rejected: {
    label: { ar: "مرفوض", en: "Rejected" },
    cls: "bg-destructive/10 text-destructive",
  },
};

const AdminTutorApplications = () => {
  const { tr, d } = useLanguage();
  const [apps, setApps] = useState<TutorApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<TutorApplication | null>(null);
  const [approving, setApproving] = useState(false);
  const [teacherAccess, setTeacherAccess] = useState<{
    email: string;
    whatsappError?: string | null;
    activationUrl?: string | null;
  } | null>(null);

  const fetchApps = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("tutor_applications")
      .select("*")
      .order("created_at", { ascending: false });
    if (error)
      toast.error(tr("خطأ في التحميل:", "Load error: ") + error.message);
    setApps((data as TutorApplication[]) || []);
    setLoading(false);
  }, [tr]);

  useEffect(() => {
    fetchApps();
  }, [fetchApps]);

  useEffect(() => {
    const channel = supabase
      .channel(
        `admin-tutor-applications-${Math.random().toString(36).slice(2)}`,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tutor_applications" },
        () => fetchApps(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchApps]);

  const openCvFile = async (path: string) => {
    const { data, error } = await supabase.storage
      .from(tutorFileBucket(path))
      .createSignedUrl(path, 300);
    if (error || !data?.signedUrl)
      return toast.error(tr("تعذر فتح الملف", "Couldn't open the file"));
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const setStatus = async (id: string, status: string) => {
    const { error } = await supabase
      .from("tutor_applications")
      .update({ status })
      .eq("id", id);
    if (error) return toast.error(tr("خطأ:", "Error: ") + error.message);
    toast.success(tr("تم التحديث", "Updated"));
    setApps((p) => p.map((a) => (a.id === id ? { ...a, status } : a)));
    setSelected((s) => (s && s.id === id ? { ...s, status } : s));
  };

  const approveAsTeacher = async (a: TutorApplication) => {
    if (
      !confirm(
        tr(
          `سيتم إنشاء حساب معلم للمتقدم ${a.full_name} (${a.email}). متابعة؟`,
          `A tutor account will be created for ${a.full_name} (${a.email}). Continue?`,
        ),
      )
    )
      return;
    setApproving(true);
    try {
      const password = `Ostaze#${Math.random().toString(36).slice(2, 10)}${Math.floor(Math.random() * 90 + 10)}`;
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await supabase.functions.invoke("manage-roles", {
        body: {
          action: "approve_tutor",
          email: a.email,
          password,
          phone: a.phone,
          full_name: a.full_name,
          university: a.university || null,
          subjects: a.specialization ? [a.specialization] : [],
        },
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (res.error) throw new Error(await functionErrorMessage(res.error));
      const result = res.data as {
        error?: string;
        created?: boolean;
        message?: string;
        user_id?: string;
        whatsapp_error?: string | null;
        activation_url?: string | null;
      };
      if (result?.error) throw new Error(result.error);

      // If the applicant uploaded a photo and allowed public use, set it as their avatar.
      if (result?.user_id && a.photo_file_path && a.use_photo_as_avatar) {
        try {
          const url = await copyApplicantPhotoToAvatar(
            a.photo_file_path,
            result.user_id,
          );
          const { data: saved, error: saveErr } = await supabase
            .from("profiles")
            .update({ avatar_url: url })
            .eq("user_id", result.user_id)
            .select("user_id");
          if (saveErr || !saved?.length) throw saveErr ?? new Error("blocked");
        } catch {
          toast.warning(
            tr(
              "تم إنشاء الحساب لكن تعذر نقل الصورة الشخصية",
              "Account created, but the profile photo couldn't be moved",
            ),
          );
        }
      }

      await setStatus(a.id, "accepted");
      toast.success(
        result?.message || tr("تمت الإضافة كمعلم", "Added as a tutor"),
      );
      setTeacherAccess({
        email: a.email,
        whatsappError: result?.whatsapp_error ?? null,
        activationUrl: result?.activation_url ?? null,
      });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr("خطأ غير متوقع", "Unexpected error"),
      );
    }
    setApproving(false);
  };

  const filtered = useMemo(
    () =>
      apps.filter((a) => {
        if (statusFilter !== "all" && a.status !== statusFilter) return false;
        if (!q) return true;
        const s = q.toLowerCase();
        return [
          a.full_name,
          a.email,
          a.phone,
          a.specialization,
          a.university,
          a.country,
        ].some((v) => v?.toLowerCase().includes(s));
      }),
    [apps, q, statusFilter],
  );

  const stats = {
    total: apps.length,
    new: apps.filter((a) => a.status === "new").length,
    accepted: apps.filter((a) => a.status === "accepted").length,
  };

  const Row = ({ label, value }: { label: string; value?: string | null }) =>
    value ? (
      <div className="flex gap-2 text-sm py-1.5 border-b border-border/60">
        <span className="text-muted-foreground min-w-[130px]">{label}</span>
        <span className="font-medium break-all">{value}</span>
      </div>
    ) : null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="grid grid-cols-3 gap-4">
        {[
          {
            label: tr("إجمالي الطلبات", "Total applications"),
            value: stats.total,
            cls: "bg-primary/10 text-primary",
          },
          {
            label: tr("طلبات جديدة", "New applications"),
            value: stats.new,
            cls: "bg-warning/10 text-warning",
          },
          {
            label: tr("مقبولون", "Accepted"),
            value: stats.accepted,
            cls: "bg-success/10 text-success",
          },
        ].map((s) => (
          <div key={s.label} className="card-base p-5 flex items-center gap-3">
            <motion.div
              whileHover={{ scale: 1.1 }}
              className={`icon-box ${s.cls}`}
            >
              <UserPlus size={20} />
            </motion.div>
            <div>
              <div className="text-xl font-black">{s.value}</div>
              <div className="text-muted-foreground text-xs">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="card-base p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={16}
            className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tr(
              "ابحث بالاسم، البريد، التخصص...",
              "Search by name, email, specialization...",
            )}
            className="input-base !ps-10 !py-2.5 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-base !py-2.5 text-sm w-auto"
        >
          <option value="all">{tr("كل الحالات", "All statuses")}</option>
          {Object.entries(STATUSES).map(([k, v]) => (
            <option key={k} value={k}>
              {d(v.label)}
            </option>
          ))}
        </select>
        <button
          onClick={fetchApps}
          className="btn-ghost flex items-center gap-2 text-sm px-3 py-2.5"
        >
          <RefreshCw size={16} /> {tr("تحديث", "Refresh")}
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-primary" size={28} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card-base p-12 text-center text-muted-foreground">
          {tr("لا توجد طلبات انضمام حتى الآن", "No tutor applications yet")}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((a) => (
            <div
              key={a.id}
              className="card-base p-5 flex flex-wrap items-center gap-4"
            >
              <div className="flex-1 min-w-[200px]">
                <div className="font-black">{a.full_name}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  {[a.specialization, a.university, a.country]
                    .filter(Boolean)
                    .join(" • ")}
                </div>
                <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                  <a
                    href={`mailto:${a.email}`}
                    className="flex items-center gap-1 hover:text-primary"
                  >
                    <Mail size={13} /> {a.email}
                  </a>
                  <a
                    href={`https://wa.me/${a.phone.replace(/[^\d]/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 hover:text-primary"
                  >
                    <Phone size={13} /> {a.phone}
                  </a>
                </div>
              </div>
              <span
                className={`text-xs font-bold px-3 py-1.5 rounded-full ${STATUSES[a.status]?.cls || "bg-muted"}`}
              >
                {d(STATUSES[a.status]?.label) || a.status}
              </span>
              <div className="text-xs text-muted-foreground">
                {new Date(a.created_at).toLocaleDateString(
                  tr("ar-EG", "en-GB"),
                )}
              </div>
              <button
                onClick={() => setSelected(a)}
                className="btn-primary text-sm px-4 py-2"
              >
                {tr("التفاصيل", "Details")}
              </button>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4"
          onClick={() => setSelected(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-card rounded-2xl shadow-xl w-full max-w-2xl max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-card">
              <h3 className="font-black text-lg">{selected.full_name}</h3>
              <button
                onClick={() => setSelected(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-5 space-y-1">
              <Row label={tr("البريد", "Email")} value={selected.email} />
              <Row label={tr("واتساب", "WhatsApp")} value={selected.phone} />
              <Row
                label={tr("الجنسية", "Nationality")}
                value={selected.nationality}
              />
              <Row label={tr("الدولة", "Country")} value={selected.country} />

              <Row
                label={tr("التخصص", "Specialization")}
                value={selected.specialization}
              />
              <Row
                label={tr("الجامعة", "University")}
                value={selected.university}
              />
              <Row label={tr("المؤهل", "Degree")} value={selected.degree} />
              <Row
                label={tr("سنوات الخبرة", "Years of experience")}
                value={selected.experience}
              />
              <Row
                label={tr("لغة التدريس", "Teaching language")}
                value={selected.teach_lang}
              />
              <Row label={tr("المواد", "Courses")} value={selected.courses} />
              <Row
                label={tr("سبق التسجيل", "Recorded before")}
                value={selected.recorded_before}
              />
              <Row
                label={tr("مكان هادئ", "Quiet place")}
                value={selected.quiet_place}
              />
              <Row
                label={tr("الأدوات", "Tools")}
                value={selected.tools?.join(", ")}
              />

              <Row
                label={tr(
                  "استخدام صورته كصورة ملف شخصي",
                  "Use photo as profile picture",
                )}
                value={
                  selected.photo_file_path
                    ? selected.use_photo_as_avatar
                      ? tr("نعم", "Yes")
                      : tr("لا", "No")
                    : null
                }
              />
              <div className="flex flex-wrap gap-3 pt-4">
                {selected.cv_file_path && (
                  <button
                    onClick={() => openCvFile(selected.cv_file_path!)}
                    className="btn-ghost text-sm flex items-center gap-2 px-3 py-2"
                  >
                    <FileDown size={15} />{" "}
                    {tr("ملف السيرة الذاتية المرفوع", "Uploaded CV file")}
                  </button>
                )}
                {selected.cv_link && (
                  <a
                    href={selected.cv_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-ghost text-sm flex items-center gap-2 px-3 py-2"
                  >
                    <ExternalLink size={15} /> {tr("السيرة الذاتية", "CV")}
                  </a>
                )}
                {selected.demo_link && (
                  <a
                    href={selected.demo_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-ghost text-sm flex items-center gap-2 px-3 py-2"
                  >
                    <ExternalLink size={15} />{" "}
                    {tr("رابط فيديو الشرح", "Teaching video link")}
                  </a>
                )}
                {selected.photo_file_path && (
                  <button
                    onClick={() => openCvFile(selected.photo_file_path!)}
                    className="btn-ghost text-sm flex items-center gap-2 px-3 py-2"
                  >
                    <FileDown size={15} />{" "}
                    {tr("الصورة الشخصية", "Profile photo")}
                  </button>
                )}
                {selected.demo_file_path && (
                  <button
                    onClick={() => openCvFile(selected.demo_file_path!)}
                    className="btn-ghost text-sm flex items-center gap-2 px-3 py-2"
                  >
                    <FileDown size={15} />{" "}
                    {tr("فيديو الشرح المرفوع", "Uploaded teaching video")}
                  </button>
                )}
              </div>
              <div className="pt-5">
                <button
                  onClick={() => approveAsTeacher(selected)}
                  disabled={approving}
                  className="btn-primary w-full flex items-center justify-center gap-2 py-3 disabled:opacity-60"
                >
                  {approving ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Check size={16} />
                  )}
                  {tr(
                    "قبول وإضافته كمعلم مباشرة",
                    "Accept and add as tutor now",
                  )}
                </button>
                <p className="text-xs text-muted-foreground mt-2">
                  {tr(
                    "ينشئ حساب معلم بنفس بريد المتقدم (أو يرقّي حسابه الحالي) ويظهر فوراً في صفحة المعلمين.",
                    "Creates a tutor account with the applicant's email (or upgrades their existing account) and shows it on the tutors page right away.",
                  )}
                </p>
              </div>
              <div className="pt-5 flex flex-wrap gap-2">
                {Object.entries(STATUSES).map(([k, v]) => (
                  <button
                    key={k}
                    onClick={() => setStatus(selected.id, k)}
                    className={`text-sm font-bold px-4 py-2 rounded-xl transition ${selected.status === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-primary/10"}`}
                  >
                    {d(v.label)}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {teacherAccess && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/50 p-4">
          <div className="bg-card rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="font-black text-lg">
              {tr("تم إنشاء حساب المعلم ✅", "Tutor account created ✅")}
            </h3>
            <p className="text-sm text-muted-foreground">
              {teacherAccess.activationUrl
                ? tr(
                    "رابط تفعيل الحساب بيتبعت للمعلم على واتساب: يختار منه كلمة المرور ويدخل حسابه على طول. الرابط صالح 7 أيام ولمرة واحدة، والضغط على القبول تاني بيبعت رابط جديد.",
                    "An activation link goes to the tutor on WhatsApp: they choose a password and land in their account. It works once for 7 days; approving again sends a new one.",
                  )
                : tr(
                    "الحساب ده كان مستخدم قبل كده، فبيدخل بكلمة المرور بتاعته (ومن غير رابط تفعيل). اتبعتله رابط تسجيل الدخول على واتساب.",
                    "This account was already in use, so it keeps its own password (no activation link). A sign-in link was sent on WhatsApp.",
                  )}
            </p>
            <div className="space-y-2 text-sm">
              <div className="p-3 rounded-xl bg-muted break-all">
                <b>{tr("البريد:", "Email:")}</b> {teacherAccess.email}
              </div>
              {teacherAccess.whatsappError ? (
                <div className="text-xs text-warning">
                  {tr(
                    "تعذر الإرسال تلقائيًا عبر واتساب:",
                    "Couldn't send automatically on WhatsApp:",
                  )}{" "}
                  {teacherAccess.whatsappError} —{" "}
                  {tr(
                    "انسخ رابط التفعيل وابعته له بنفسك.",
                    "Copy the activation link and send it yourself.",
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-muted">
                  {tr(
                    "تم الإرسال عبر واتساب بنجاح.",
                    "Sent on WhatsApp successfully.",
                  )}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(teacherAccess.email);
                  toast.success(tr("تم نسخ البريد", "Email copied"));
                }}
                className="btn-ghost flex-1 flex items-center justify-center gap-2 py-2.5"
              >
                <Copy size={15} /> {tr("نسخ البريد", "Copy email")}
              </button>
              {teacherAccess.activationUrl && (
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(teacherAccess.activationUrl!);
                    toast.success(
                      tr("تم نسخ رابط التفعيل", "Activation link copied"),
                    );
                  }}
                  className="btn-ghost flex-1 flex items-center justify-center gap-2 py-2.5"
                >
                  <Copy size={15} />{" "}
                  {tr("نسخ رابط التفعيل", "Copy activation link")}
                </button>
              )}

              <button
                onClick={() => setTeacherAccess(null)}
                className="btn-primary flex-1 py-2.5"
              >
                {tr("تم", "Done")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminTutorApplications;
