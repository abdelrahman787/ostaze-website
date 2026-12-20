import { useState, useEffect, useCallback, useRef } from "react";
import { AppHeaderControls } from "@/components/HeaderControls";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate, Link } from "@/lib/router-compat";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { uploadTeacherAvatar } from "@/lib/avatarUpload";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import {
  GraduationCap,
  Users,
  Search,
  Plus,
  Shield,
  Video,
  BookOpen,
  Loader2,
  Upload,
  X,
  FileText,
  UserPlus,
  Home,
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  Clock,
  Menu,
  LogOut,
  LayoutDashboard,
  User,
  Lock,
  Calendar,
  CreditCard,
  RefreshCw,
  AlertTriangle,
  BookMarked,
  Wallet,
  Share2,
  Contact,
} from "lucide-react";
import { motion } from "framer-motion";
import SalesHub from "@/components/SalesHub";
import NotificationBell from "@/components/NotificationBell";
import AdminCourses from "@/components/AdminCourses";
import AdminIgcse from "@/components/admin/AdminIgcse";
import AdminInvoices from "@/components/AdminInvoices";
import AdminTeacherFinance from "@/components/admin/AdminTeacherFinance";
import AdminTutorApplications from "@/components/AdminTutorApplications";
import AdminAutomationDiagnostics from "@/components/AdminAutomationDiagnostics";
import AdminDriveRecordings from "@/components/admin/AdminDriveRecordings";
import AdminSharedLectures from "@/components/admin/AdminSharedLectures";
import AdminLeads from "@/components/admin/AdminLeads";
import NoIndex from "@/components/NoIndex";
import TeacherCoursesPicker from "@/components/admin/TeacherCoursesPicker";
import { MAJORS } from "@/lib/teacherMajors";
import { resolveDisplayName } from "@/lib/teacherNameTranslate";

import { uploadVideoToBunny } from "@/lib/bunnyVideo";
import { functionErrorMessage } from "@/lib/functionError";

// --- Types ---
type AdminTab =
  | "overview"
  | "sales"
  | "invoices"
  | "finance"
  | "teachers"
  | "students"
  | "courses"
  | "igcse"
  | "lectures"
  | "shared"
  | "leads"
  | "availability"
  | "applications"
  | "diagnostics"
  | "admins"
  | "password";

type AdminDataArea = AdminTab | "stats" | "profiles";

const ADMIN_TABS: AdminTab[] = [
  "overview",
  "sales",
  "invoices",
  "finance",
  "teachers",
  "students",
  "courses",
  "igcse",
  "lectures",
  "shared",
  "leads",
  "availability",
  "applications",
  "diagnostics",
  "admins",
  "password",
];

const isAdminTab = (value: unknown): value is AdminTab =>
  typeof value === "string" && ADMIN_TABS.includes(value as AdminTab);

interface SidebarSection {
  section: string;
  items: Array<{
    icon: LucideIcon;
    label: string;
    tab: AdminTab;
    description?: string;
  }>;
}

interface TeacherRow {
  user_id: string;
  full_name: string | null;
  full_name_en: string | null;
  phone: string | null;
  bio: string | null;
  bio_en: string | null;
  avatar_url: string | null;
  university: string | null;
  university_en: string | null;
  major: string | null;
  major_en: string | null;
  price: number | null;
  subjects: string[];
  subjects_en: string[];
  verified: boolean;
}

interface LectureRow {
  id: string;
  title: string;
  subject: string | null;
  teacher_id: string;
  student_id: string;
  video_url: string | null;
  pdf_url: string | null;
  bunny_video_id: string | null;
  created_at: string;
  teacher_name?: string;
  student_name?: string;
}

interface StudentRow {
  user_id: string;
  full_name: string | null;
  full_name_en: string | null;
  email: string | null;
  email_verified: boolean | null;
  last_sign_in_at: string | null;
  phone: string | null;
  country: string | null;
  timezone: string | null;
  onboarding_completed: boolean | null;
  welcome_whatsapp_sent_at: string | null;
  created_at: string;
  updated_at: string | null;
}

interface AdminUser {
  user_id: string;
  full_name: string | null;
}

interface ProfileOption {
  user_id: string;
  full_name: string | null;
  account_type: string | null;
}

interface AvailabilitySlot {
  id: string;
  teacher_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
  teacher_name?: string;
}

// --- Sub-components ---
const StatCard = ({
  label,
  value,
  icon: Icon,
  color,
  index,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  color: string;
  index: number;
}) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: index * 0.04 }}
    className="card-base p-5 h-full"
  >
    <div className="flex items-center gap-3">
      <div className={`icon-box ${color}`}>
        <Icon size={20} />
      </div>
      <div>
        <div className="text-2xl font-black">{value}</div>
        <div className="text-muted-foreground text-xs">{label}</div>
      </div>
    </div>
  </motion.div>
);

const LoadingPanel = ({ label }: { label?: string }) => {
  const { tr } = useLanguage();
  return (
    <div className="card-base p-12 text-center">
      <Loader2 className="mx-auto animate-spin text-primary mb-3" size={30} />
      <p className="text-sm font-bold text-muted-foreground">
        {label ?? tr("جاري تحميل البيانات...", "Loading data...")}
      </p>
    </div>
  );
};

const EmptyPanel = ({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
}) => (
  <div className="card-base p-12 text-center">
    <Icon size={40} className="mx-auto text-muted-foreground/30 mb-3" />
    <p className="font-extrabold">{title}</p>
    {description && (
      <p className="text-sm text-muted-foreground mt-1">{description}</p>
    )}
  </div>
);

const ErrorPanel = ({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) => {
  const { tr } = useLanguage();
  return (
    <div className="card-base p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-destructive/30">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
          <AlertTriangle size={18} />
        </div>
        <div>
          <p className="font-extrabold">
            {tr("تعذر تحميل البيانات", "Couldn't load the data")}
          </p>
          <p className="text-sm text-muted-foreground mt-1">{message}</p>
        </div>
      </div>
      <button
        onClick={onRetry}
        className="btn-outline !px-4 !py-2 text-sm inline-flex items-center gap-2 justify-center"
      >
        <RefreshCw size={14} /> {tr("إعادة المحاولة", "Retry")}
      </button>
    </div>
  );
};

const ModalWrapper = ({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40">
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-card rounded-2xl shadow-xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto"
    >
      {children}
    </motion.div>
  </div>
);

// --- Main Component ---
const Admin = () => {
  const { user, loading: authLoading, logout, changePassword } = useAuth();
  const { t, lang, tr } = useLanguage();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const isArabic = lang === "ar";

  // Listen for notification-driven tab switch
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (isAdminTab(detail)) setActiveTab(detail);
    };
    window.addEventListener("switch-dashboard-tab", handler);
    return () => window.removeEventListener("switch-dashboard-tab", handler);
  }, []);

  // Back from Google's consent screen (google-drive-connect redirects here).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const drive = params.get("drive");
    if (!drive) return;
    setActiveTab("diagnostics");
    if (drive === "connected")
      toast.success(tr("تم ربط Google Drive", "Google Drive connected"));
    else
      toast.error(
        drive === "denied"
          ? tr("الربط اتلغى من Google", "Google sign-in was cancelled")
          : drive === "no_refresh"
            ? tr(
                "Google ما ادّاش صلاحية دائمة. شيل وصول التطبيق من حساب Google وجرّب تاني.",
                "Google gave no lasting access. Remove the app's access in your Google account and try again.",
              )
            : tr(
                "تعذر ربط Google Drive. جرّب تاني.",
                "Couldn't connect Google Drive. Try again.",
              ),
        { duration: 10000 },
      );
    params.delete("drive");
    const rest = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${rest ? `?${rest}` : ""}`,
    );
  }, [tr]);
  const [teacherSearch, setTeacherSearch] = useState("");
  const [lectureSearch, setLectureSearch] = useState("");
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataErrors, setDataErrors] = useState<
    Partial<Record<AdminDataArea, string>>
  >({});
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ teachers: 0, students: 0, lectures: 0 });
  const [teacherPage, setTeacherPage] = useState(0);
  const TEACHERS_PER_PAGE = 10;
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Lectures state
  const [lectures, setLectures] = useState<LectureRow[]>([]);
  const [lecturesLoading, setLecturesLoading] = useState(true);
  const [showAddLecture, setShowAddLecture] = useState(false);
  const [lectureForm, setLectureForm] = useState({
    title: "",
    subject: "",
    teacher_id: "",
    student_id: "",
  });
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [allProfiles, setAllProfiles] = useState<ProfileOption[]>([]);

  // Students tab state
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentSearch, setStudentSearch] = useState("");
  const videoRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);

  // Edit lecture state
  const [editLecture, setEditLecture] = useState<LectureRow | null>(null);
  const [editVideoFile, setEditVideoFile] = useState<File | null>(null);
  const [editPdfFile, setEditPdfFile] = useState<File | null>(null);
  const [editUploading, setEditUploading] = useState(false);
  const [editUploadProgress, setEditUploadProgress] = useState(0);
  const editVideoRef = useRef<HTMLInputElement>(null);
  const editPdfRef = useRef<HTMLInputElement>(null);

  // Admins state
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(true);

  // Teacher availability state
  const [teacherAvailability, setTeacherAvailability] = useState<
    AvailabilitySlot[]
  >([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);

  // Add teacher modal
  const [showAddTeacher, setShowAddTeacher] = useState(false);
  const [teacherForm, setTeacherForm] = useState({
    email: "",
    password: "",
    full_name: "",
    university: "",
    subjects: "",
  });
  const [addingTeacher, setAddingTeacher] = useState(false);

  // Edit teacher modal
  const [editTeacher, setEditTeacher] = useState<TeacherRow | null>(null);
  const [editTeacherForm, setEditTeacherForm] = useState({
    full_name: "",
    full_name_en: "",
    phone: "",
    bio: "",
    bio_en: "",
    university: "",
    university_en: "",
    major: "",
    major_en: "",
    price: "",
    subjects: "",
    subjects_en: "",
    verified: false,
    avatar_url: "",
  });
  const [editTeacherBank, setEditTeacherBank] = useState<{
    account_holder: string;
    bank_name: string;
    country: string | null;
    iban: string | null;
    account_number: string | null;
    swift: string | null;
    balance: number;
  } | null>(null);
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const setAreaError = useCallback((area: AdminDataArea, message?: string) => {
    setDataErrors((prev) => {
      const next = { ...prev };
      if (message) next[area] = message;
      else delete next[area];
      return next;
    });
  }, []);

  const openEditTeacher = (tc: TeacherRow) => {
    setEditTeacher(tc);
    setEditTeacherBank(null);
    supabase
      .from("teacher_bank_accounts")
      .select("*")
      .eq("user_id", tc.user_id)
      .maybeSingle()
      .then(({ data }) => setEditTeacherBank(data ?? null));
    setEditTeacherForm({
      full_name: tc.full_name || "",
      full_name_en: tc.full_name_en || "",
      phone: tc.phone || "",
      bio: tc.bio || "",
      bio_en: tc.bio_en || "",
      university: tc.university || "",
      university_en: tc.university_en || "",
      major: tc.major || "",
      major_en: tc.major_en || "",
      price: tc.price != null ? String(tc.price) : "",
      subjects: (tc.subjects || []).join(", "),
      subjects_en: (tc.subjects_en || []).join(", "),
      verified: tc.verified,
      avatar_url: tc.avatar_url || "",
    });
  };

  const handleSaveTeacher = async () => {
    if (!editTeacher) return;
    setSavingTeacher(true);
    const f = editTeacherForm;
    const subjects = f.subjects
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const subjects_en = f.subjects_en
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const price = f.price.trim() === "" ? null : Number(f.price);

    // .select() so a save that row security blocks reports an error instead of
    // "saved" with nothing changed.
    const { data: pRows, error: pQueryErr } = await supabase
      .from("profiles")
      .update({
        full_name: f.full_name || null,
        full_name_en: f.full_name_en || null,
        phone: f.phone || null,
        bio: f.bio || null,
        bio_en: f.bio_en || null,
        avatar_url: f.avatar_url || null,
      })
      .eq("user_id", editTeacher.user_id)
      .select("user_id");
    const pErr =
      pQueryErr ??
      (pRows?.length
        ? null
        : new Error(
            tr(
              "لم يتم حفظ الاسم/النبذة/الصورة (لا توجد صلاحية).",
              "Name/bio/photo were not saved (no permission).",
            ),
          ));

    const { error: tErr } = await supabase
      .from("teacher_profiles")
      .update({
        university: f.university || null,
        university_en: f.university_en || null,
        major: f.major || null,
        major_en: f.major_en || null,
        price,
        subjects,
        subjects_en,
        verified: f.verified,
      })
      .eq("user_id", editTeacher.user_id);

    setSavingTeacher(false);
    if (pErr || tErr) {
      toast.error((pErr || tErr)!.message);
      return;
    }

    toast.success(tr("تم حفظ بيانات المعلم ✓", "Tutor details saved ✓"));
    setTeachers((prev) =>
      prev.map((tc) =>
        tc.user_id === editTeacher.user_id
          ? {
              ...tc,
              full_name: f.full_name || null,
              full_name_en: f.full_name_en || null,
              phone: f.phone || null,
              bio: f.bio || null,
              bio_en: f.bio_en || null,
              avatar_url: f.avatar_url || null,

              university: f.university || null,
              university_en: f.university_en || null,
              major: f.major || null,
              major_en: f.major_en || null,
              price,
              subjects,
              subjects_en,
              verified: f.verified,
            }
          : tc,
      ),
    );
    setEditTeacher(null);
  };

  // Add admin/moderator modal
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [addAdminEmail, setAddAdminEmail] = useState("");
  const [addAdminRole, setAddAdminRole] = useState<"admin" | "moderator">(
    "moderator",
  );
  const [addingAdmin, setAddingAdmin] = useState(false);

  // Password change
  const [pwForm, setPwForm] = useState({ current: "", newPw: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);

  const DAYS = [
    t("day_sun"),
    t("day_mon"),
    t("day_tue"),
    t("day_wed"),
    t("day_thu"),
    t("day_fri"),
    t("day_sat"),
  ];

  // --- Data Fetching ---
  const fetchTeachers = useCallback(async () => {
    setLoading(true);
    const { data: teacherProfiles, error: teacherError } = await supabase
      .from("teacher_profiles")
      .select(
        "user_id, university, university_en, major, major_en, verified, subjects, subjects_en, price",
      );

    if (teacherError) {
      setAreaError("teachers", teacherError.message);
      setTeachers([]);
      setLoading(false);
      return;
    }

    if (!teacherProfiles || teacherProfiles.length === 0) {
      setAreaError("teachers");
      setTeachers([]);
      setLoading(false);
      return;
    }

    const userIds = teacherProfiles.map((tp) => tp.user_id);
    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select(
        "user_id, full_name, full_name_en, phone, bio, bio_en, avatar_url",
      )
      .in("user_id", userIds);

    if (profilesError) {
      setAreaError("teachers", profilesError.message);
      setTeachers([]);
      setLoading(false);
      return;
    }

    const profileMap = new Map(profiles?.map((p) => [p.user_id, p]) || []);

    const merged: TeacherRow[] = teacherProfiles.map((tp) => {
      const profile = profileMap.get(tp.user_id);
      return {
        user_id: tp.user_id,
        full_name: profile?.full_name || null,
        full_name_en: profile?.full_name_en || null,
        phone: profile?.phone || null,
        bio: profile?.bio || null,
        bio_en: profile?.bio_en || null,
        avatar_url: profile?.avatar_url || null,
        university: tp.university,
        university_en: tp.university_en ?? null,
        major: tp.major ?? null,
        major_en: tp.major_en ?? null,
        price: tp.price ?? null,
        subjects: (tp.subjects as string[]) || [],
        subjects_en: (tp.subjects_en as string[]) || [],
        verified: tp.verified ?? false,
      };
    });

    setTeachers(merged);
    setAreaError("teachers");
    setLoading(false);
  }, [setAreaError]);

  const fetchStats = useCallback(async () => {
    const [teacherResult, studentResult, lectureResult] = await Promise.all([
      supabase
        .from("profiles")
        .select("*", { count: "exact", head: true })
        .eq("account_type", "teacher"),
      supabase
        .from("profiles")
        .select("*", { count: "exact", head: true })
        .eq("account_type", "student"),
      supabase.from("lectures").select("*", { count: "exact", head: true }),
    ]);

    const firstError =
      teacherResult.error || studentResult.error || lectureResult.error;
    if (firstError) {
      setAreaError("stats", firstError.message);
      return;
    }

    setStats({
      teachers: teacherResult.count || 0,
      students: studentResult.count || 0,
      lectures: lectureResult.count || 0,
    });
    setAreaError("stats");
  }, [setAreaError]);

  const fetchLectures = useCallback(async () => {
    setLecturesLoading(true);
    const { data, error } = await supabase
      .from("lectures")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      setAreaError("lectures", error.message);
      setLectures([]);
      setLecturesLoading(false);
      return;
    }
    if (data && data.length > 0) {
      const allUserIds = [
        ...new Set(data.flatMap((l) => [l.teacher_id, l.student_id])),
      ];
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("user_id, full_name")
        .in("user_id", allUserIds);
      if (profilesError) {
        setAreaError("lectures", profilesError.message);
        setLectures([]);
        setLecturesLoading(false);
        return;
      }
      const pMap = new Map(
        profiles?.map((p) => [p.user_id, p.full_name]) || [],
      );
      setLectures(
        data.map((l) => ({
          ...l,
          teacher_name: pMap.get(l.teacher_id) || "—",
          student_name: pMap.get(l.student_id) || "—",
        })) as LectureRow[],
      );
    } else {
      setLectures([]);
    }
    setAreaError("lectures");
    setLecturesLoading(false);
  }, [setAreaError]);

  const fetchProfiles = useCallback(async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("user_id, full_name, account_type");
    if (error) {
      setAreaError("profiles", error.message);
      setAllProfiles([]);
      return;
    }
    setAllProfiles(data || []);
    setAreaError("profiles");
  }, [setAreaError]);

  const fetchStudents = useCallback(async () => {
    setStudentsLoading(true);
    const { data, error } = await supabase.rpc("get_admin_students");
    if (error) {
      setAreaError("students", error.message);
      toast.error(error.message);
      setStudents([]);
      setStudentsLoading(false);
      return;
    }
    setStudents((data as StudentRow[]) || []);
    setAreaError("students");
    setStudentsLoading(false);
  }, [setAreaError]);

  const fetchAdmins = useCallback(async () => {
    setAdminsLoading(true);
    const { data: roles, error: rolesError } = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    if (rolesError) {
      setAreaError("admins", rolesError.message);
      setAdmins([]);
      setAdminsLoading(false);
      return;
    }
    if (roles && roles.length > 0) {
      const ids = roles.map((r) => r.user_id);
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("user_id, full_name")
        .in("user_id", ids);
      if (profilesError) {
        setAreaError("admins", profilesError.message);
        setAdmins([]);
        setAdminsLoading(false);
        return;
      }
      const profileMap = new Map(
        profiles?.map((p) => [p.user_id, p.full_name]) || [],
      );
      setAdmins(
        ids.map((id) => ({
          user_id: id,
          full_name: profileMap.get(id) || null,
        })),
      );
    } else {
      setAdmins([]);
    }
    setAreaError("admins");
    setAdminsLoading(false);
  }, [setAreaError]);

  const fetchTeacherAvailability = useCallback(async () => {
    setAvailabilityLoading(true);
    const { data, error } = await supabase
      .from("teacher_availability")
      .select("*")
      .eq("is_active", true)
      .order("day_of_week")
      .order("start_time");

    if (error) {
      setAreaError("availability", error.message);
      setTeacherAvailability([]);
      setAvailabilityLoading(false);
      return;
    }

    if (data && data.length > 0) {
      const teacherIds = [...new Set(data.map((s) => s.teacher_id))];
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("user_id, full_name")
        .in("user_id", teacherIds);
      if (profilesError) {
        setAreaError("availability", profilesError.message);
        setTeacherAvailability([]);
        setAvailabilityLoading(false);
        return;
      }
      const pMap = new Map(
        profiles?.map((p) => [p.user_id, p.full_name]) || [],
      );
      setTeacherAvailability(
        data.map((s) => ({
          ...s,
          teacher_name: pMap.get(s.teacher_id) || "—",
        })),
      );
    } else {
      setTeacherAvailability([]);
    }
    setAreaError("availability");
    setAvailabilityLoading(false);
  }, [setAreaError]);

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    fetchTeachers();
    fetchStats();
    fetchLectures();
    fetchProfiles();
    fetchStudents();
    fetchAdmins();
    fetchTeacherAvailability();
  }, [
    user,
    fetchTeachers,
    fetchStats,
    fetchLectures,
    fetchProfiles,
    fetchStudents,
    fetchAdmins,
    fetchTeacherAvailability,
  ]);

  const refreshAdminData = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    setRefreshing(true);
    await Promise.all([
      fetchTeachers(),
      fetchStats(),
      fetchLectures(),
      fetchProfiles(),
      fetchStudents(),
      fetchAdmins(),
      fetchTeacherAvailability(),
    ]);
    setRefreshing(false);
    toast.success(
      isArabic ? "تم تحديث بيانات لوحة الإدارة" : "Admin data refreshed",
    );
  }, [
    user,
    isArabic,
    fetchTeachers,
    fetchStats,
    fetchLectures,
    fetchProfiles,
    fetchStudents,
    fetchAdmins,
    fetchTeacherAvailability,
  ]);

  const openTab = useCallback((tab: AdminTab) => {
    setActiveTab(tab);
    setTeacherSearch("");
    setLectureSearch("");
    setStudentSearch("");
    setTeacherPage(0);
    setSidebarOpen(false);
  }, []);

  // --- Handlers ---
  const handleVerify = async (userId: string) => {
    const { error } = await supabase
      .from("teacher_profiles")
      .update({ verified: true })
      .eq("user_id", userId);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success(t("teacher_verified"));
      setTeachers((prev) =>
        prev.map((tc) =>
          tc.user_id === userId ? { ...tc, verified: true } : tc,
        ),
      );
    }
  };

  const handleDeleteTeacher = async (userId: string) => {
    if (!confirm(t("admin_delete") + "?")) return;
    const { error } = await supabase
      .from("teacher_profiles")
      .delete()
      .eq("user_id", userId);
    if (error) {
      toast.error(error.message);
      return;
    }
    await supabase
      .from("profiles")
      .update({ account_type: "student" })
      .eq("user_id", userId);
    toast.success(t("admin_delete") + " ✓");
    setTeachers((prev) => prev.filter((tc) => tc.user_id !== userId));
    fetchStats();
    fetchProfiles();
  };

  const handleAddLecture = async () => {
    if (
      !lectureForm.title ||
      !lectureForm.teacher_id ||
      !lectureForm.student_id
    ) {
      toast.error(t("admin_fill_required_fields"));
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    let pdf_url: string | null = null;
    let bunny_video_id: string | null = null;
    const uploadedPdfPaths: string[] = [];

    try {
      // Upload video to Bunny.net Stream (encrypted + watermarked playback)
      if (videoFile) {
        bunny_video_id = await uploadVideoToBunny(
          videoFile,
          lectureForm.title,
          (pct) => setUploadProgress(pct),
        );
      }
      if (pdfFile) {
        const ext = pdfFile.name.split(".").pop();
        const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error } = await supabase.storage
          .from("lecture-pdfs")
          .upload(path, pdfFile);
        if (error) throw error;
        uploadedPdfPaths.push(path);
        pdf_url = path;
      }

      const { error } = await supabase.from("lectures").insert({
        title: lectureForm.title,
        subject: lectureForm.subject || null,
        teacher_id: lectureForm.teacher_id,
        student_id: lectureForm.student_id,
        video_url: null,
        bunny_video_id,
        pdf_url,
      });
      if (error) {
        if (uploadedPdfPaths.length > 0)
          await supabase.storage.from("lecture-pdfs").remove(uploadedPdfPaths);
        throw error;
      }

      toast.success(t("lecture_added"));
      setShowAddLecture(false);
      setLectureForm({
        title: "",
        subject: "",
        teacher_id: "",
        student_id: "",
      });
      setVideoFile(null);
      setPdfFile(null);
      fetchLectures();
      fetchStats();
    } catch (caught) {
      const err = caught as Error;
      toast.error(err.message);
    }
    setUploading(false);
    setUploadProgress(0);
  };

  const handleEditLecture = async () => {
    if (!editLecture) return;
    setEditUploading(true);
    setEditUploadProgress(0);
    try {
      let video_url = editLecture.video_url;
      let pdf_url = editLecture.pdf_url;
      let bunny_video_id = editLecture.bunny_video_id;

      // Replacing the video → upload new one to Bunny and clear old supabase video_url
      if (editVideoFile) {
        bunny_video_id = await uploadVideoToBunny(
          editVideoFile,
          editLecture.title,
          (pct) => setEditUploadProgress(pct),
        );
        video_url = null;
      }
      if (editPdfFile) {
        const ext = editPdfFile.name.split(".").pop();
        const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error } = await supabase.storage
          .from("lecture-pdfs")
          .upload(path, editPdfFile);
        if (error) throw error;
        pdf_url = path;
      }

      const { error } = await supabase
        .from("lectures")
        .update({ video_url, pdf_url, bunny_video_id })
        .eq("id", editLecture.id);
      if (error) throw error;

      toast.success(t("lecture_updated"));
      setEditLecture(null);
      setEditVideoFile(null);
      setEditPdfFile(null);
      fetchLectures();
    } catch (caught) {
      const err = caught as Error;
      toast.error(err.message);
    }
    setEditUploading(false);
    setEditUploadProgress(0);
  };

  const handleDeleteLecture = async (id: string) => {
    if (!confirm(t("admin_delete") + "?")) return;
    const { error } = await supabase.from("lectures").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t("admin_delete") + " ✓");
    setLectures((prev) => prev.filter((l) => l.id !== id));
    fetchStats();
  };

  const handleAddTeacher = async () => {
    if (!teacherForm.email || !teacherForm.password || !teacherForm.full_name) {
      toast.error(t("admin_fill_required_fields"));
      return;
    }
    setAddingTeacher(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await supabase.functions.invoke("manage-roles", {
        body: {
          action: "create_teacher",
          email: teacherForm.email,
          password: teacherForm.password,
          full_name: teacherForm.full_name,
          university: teacherForm.university || null,
          subjects: teacherForm.subjects
            ? teacherForm.subjects
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
          price: 0,
        },
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (res.error) throw new Error(await functionErrorMessage(res.error));
      const result = res.data as { error?: string } | null;
      if (result?.error) throw new Error(result.error);
      toast.success(t("teacher_account_created"));
      setShowAddTeacher(false);
      setTeacherForm({
        email: "",
        password: "",
        full_name: "",
        university: "",
        subjects: "",
      });
      fetchTeachers();
      fetchStats();
      fetchProfiles();
    } catch (caught) {
      const err = caught as Error;
      toast.error(err.message);
    }
    setAddingTeacher(false);
  };

  const handleAddAdmin = async () => {
    if (!addAdminEmail) {
      toast.error(t("admin_enter_email"));
      return;
    }
    setAddingAdmin(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await supabase.functions.invoke("manage-roles", {
        body: { action: "add_role", email: addAdminEmail, role: addAdminRole },
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (res.error) throw new Error(await functionErrorMessage(res.error));
      const result = res.data as { error?: string } | null;
      if (result?.error) throw new Error(result.error);
      toast.success(t("admin_role_added"));
      setShowAddAdmin(false);
      setAddAdminEmail("");
      fetchAdmins();
    } catch (caught) {
      const err = caught as Error;
      toast.error(err.message);
    }
    setAddingAdmin(false);
  };

  const handleChangePassword = async () => {
    if (pwForm.newPw !== pwForm.confirm) {
      toast.error(t("password_mismatch"));
      return;
    }
    if (pwForm.newPw.length < 8) {
      toast.error(t("password_too_short"));
      return;
    }
    setPwSaving(true);
    const result = await changePassword(pwForm.current, pwForm.newPw);
    if (result.error) {
      toast.error(
        result.error === "current_password_wrong"
          ? t("current_password_wrong")
          : result.error,
      );
    } else {
      toast.success(t("password_changed"));
      setPwForm({ current: "", newPw: "", confirm: "" });
    }
    setPwSaving(false);
  };

  // --- Filters ---
  const filteredTeachers = teachers.filter((tc) => {
    if (!teacherSearch) return true;
    const q = teacherSearch.toLowerCase();
    return (
      [
        tc.full_name,
        tc.full_name_en,
        tc.university,
        tc.university_en,
        tc.major,
        tc.major_en,
        tc.phone,
      ].some((v) => (v || "").toLowerCase().includes(q)) ||
      tc.subjects.some((s) => s.toLowerCase().includes(q)) ||
      tc.subjects_en.some((s) => s.toLowerCase().includes(q))
    );
  });

  const filteredLectures = lectures.filter((l) => {
    if (!lectureSearch) return true;
    const q = lectureSearch.toLowerCase();
    return (
      l.title.toLowerCase().includes(q) ||
      l.subject?.toLowerCase().includes(q) ||
      l.teacher_name?.toLowerCase().includes(q) ||
      l.student_name?.toLowerCase().includes(q)
    );
  });

  const teacherProfilesList = allProfiles.filter(
    (p) => p.account_type === "teacher",
  );
  const studentProfilesList = allProfiles.filter(
    (p) => p.account_type === "student",
  );

  // Group availability by teacher
  const availabilityByTeacher = teacherAvailability.reduce(
    (acc, slot) => {
      const key = slot.teacher_id;
      if (!acc[key]) acc[key] = { name: slot.teacher_name || "—", slots: [] };
      acc[key].slots.push(slot);
      return acc;
    },
    {} as Record<string, { name: string; slots: AvailabilitySlot[] }>,
  );

  const filteredStudents = students.filter((st) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return [st.full_name, st.full_name_en, st.phone, st.email].some((v) =>
      (v || "").toLowerCase().includes(q),
    );
  });

  // --- Sidebar config ---
  const sidebarLinks: SidebarSection[] = [
    {
      section: t("section_main"),
      items: [
        {
          icon: LayoutDashboard,
          label: isArabic ? "نظرة عامة" : "Overview",
          tab: "overview",
          description: isArabic
            ? "ملخص سريع لكل أجزاء المنصة"
            : "A quick summary of the platform",
        },
        {
          icon: ShoppingBag,
          label: t("sales_hub"),
          tab: "sales",
          description: isArabic
            ? "طلبات الحجز والمدفوعات"
            : "Bookings and payments",
        },
        {
          icon: CreditCard,
          label: isArabic ? "الفواتير والتقارير" : "Invoices & Reports",
          tab: "invoices",
          description: isArabic
            ? "متابعة المدفوعات والفواتير"
            : "Track payments and invoices",
        },
        {
          icon: Wallet,
          label: isArabic ? "ماليات المعلمين" : "Teacher Finances",
          tab: "finance",
          description: isArabic
            ? "الأرصدة والتحويلات والمعاملات"
            : "Balances, payouts and transactions",
        },
        {
          icon: GraduationCap,
          label: t("admin_teachers"),
          tab: "teachers",
          description: isArabic
            ? "إضافة وتعديل بيانات المعلمين"
            : "Add and edit teacher profiles",
        },
        {
          icon: Users,
          label: t("admin_students"),
          tab: "students",
          description: isArabic
            ? "بيانات الطلاب المسجلين"
            : "Registered student details",
        },
        {
          icon: BookMarked,
          label: isArabic ? "المقررات" : "Courses",
          tab: "courses",
          description: isArabic
            ? "إدارة محتوى المقررات"
            : "Manage course content",
        },
        {
          icon: BookMarked,
          label: "IGCSE",
          tab: "igcse",
          description: isArabic
            ? "كورسات ومواد ومعلمي IGCSE"
            : "IGCSE courses, subjects & tutors",
        },
        {
          icon: Video,
          label: isArabic ? "المحاضرات" : "Lectures",
          tab: "lectures",
          description: isArabic
            ? "رفع وتعديل محاضرات الطلاب"
            : "Upload and edit lessons",
        },
        {
          icon: Share2,
          label: isArabic ? "محاضرات برابط وكود" : "Shared lectures",
          tab: "shared",
          description: isArabic
            ? "محاضرات مسجلة بتتشارك برابط وكود"
            : "Recorded lectures shared by link + code",
        },
        {
          icon: Contact,
          label: "Leads",
          tab: "leads",
          description: isArabic
            ? "اللي ملوا الفورم علشان يفتحوا محاضرة"
            : "People who filled the lecture form",
        },
        {
          icon: Clock,
          label: t("sidebar_available_times"),
          tab: "availability",
          description: isArabic
            ? "مواعيد المعلمين المتاحة"
            : "Teacher available slots",
        },
        {
          icon: UserPlus,
          label: isArabic ? "طلبات الانضمام كمعلم" : "Tutor Applications",
          tab: "applications",
          description: isArabic
            ? "مراجعة وقبول المتقدمين"
            : "Review and approve applicants",
        },
      ],
    },
    {
      section: t("section_account"),
      items: [
        {
          icon: Shield,
          label: isArabic ? "فحص واتساب و Zoom" : "WhatsApp & Zoom Check",
          tab: "diagnostics",
          description: isArabic
            ? "اختبار الربط الآلي"
            : "Automation diagnostics",
        },
        {
          icon: Shield,
          label: t("admin_admins"),
          tab: "admins",
          description: isArabic ? "صلاحيات الإدارة" : "Admin access",
        },
        {
          icon: Lock,
          label: t("dash_change_password"),
          tab: "password",
          description: isArabic
            ? "تغيير كلمة مرور حسابك"
            : "Change your password",
        },
      ],
    },
  ];

  const tabMeta = sidebarLinks
    .flatMap((s) => s.items)
    .find((i) => i.tab === activeTab);

  // --- Auth loading / guard ---
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="animate-spin text-primary" size={32} />
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4">
        <Shield size={48} className="text-muted-foreground/30" />
        <p className="text-muted-foreground font-bold">
          {tr(
            "ليس لديك صلاحية الوصول لهذه الصفحة",
            "You don't have access to this page",
          )}
        </p>
        <Link to="/" className="btn-primary text-sm flex items-center gap-2">
          <Home size={16} /> {tr("العودة للرئيسية", "Back to home")}
        </Link>
      </div>
    );
  }

  const currentTabLabel = tabMeta?.label || t("admin_title");
  const currentTabDescription =
    tabMeta?.description ||
    (isArabic
      ? "إدارة بيانات ومحتوى المنصة"
      : "Manage platform data and content");
  const overviewStats: Array<{
    label: string;
    value: string;
    icon: LucideIcon;
    color: string;
    tab: AdminTab;
  }> = [
    {
      label: t("admin_teachers"),
      value: String(stats.teachers),
      icon: GraduationCap,
      color: "bg-primary/10 text-primary",
      tab: "teachers",
    },
    {
      label: t("admin_students"),
      value: String(stats.students),
      icon: Users,
      color: "bg-warning/10 text-warning",
      tab: "students",
    },
    {
      label: isArabic ? "المحاضرات" : "Lectures",
      value: String(stats.lectures),
      icon: BookOpen,
      color: "bg-success/10 text-success",
      tab: "lectures",
    },
  ];
  const dataProblemCount = Object.keys(dataErrors).length;

  return (
    <div className="flex min-h-screen bg-background">
      <NoIndex title="Admin Panel" />
      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky bottom-0 start-0 z-40 w-[280px] top-0 h-screen bg-card border-e flex flex-col transition-transform duration-300 ${sidebarOpen ? "translate-x-0" : "ltr:-translate-x-full rtl:translate-x-full lg:ltr:translate-x-0 lg:rtl:translate-x-0"}`}
      >
        <div className="p-5 border-b">
          <Link
            to="/"
            className="text-xl font-black text-primary tracking-tight"
          >
            🎓 OSTAZZE
          </Link>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("admin_title")}
          </p>
        </div>
        <nav className="flex-1 overflow-y-auto p-4 space-y-6">
          {sidebarLinks.map((s) => (
            <div key={s.section}>
              <div className="text-xs font-bold text-muted-foreground mb-2 px-3">
                {s.section}
              </div>
              {s.items.map((item) => (
                <button
                  key={item.tab}
                  onClick={() => openTab(item.tab)}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm transition-colors mb-1 text-start ${activeTab === item.tab ? "bg-primary text-primary-foreground font-bold" : "text-muted-foreground hover:bg-primary/5 hover:text-foreground"}`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === item.tab ? "bg-primary-foreground/15" : "bg-muted"}`}
                  >
                    <item.icon size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate">{item.label}</span>
                    {item.description && (
                      <span
                        className={`block text-[11px] font-medium truncate ${activeTab === item.tab ? "text-primary-foreground/75" : "text-muted-foreground"}`}
                      >
                        {item.description}
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="p-4 border-t">
          <button
            onClick={() => {
              logout();
              navigate("/");
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-destructive hover:bg-destructive/10 transition-colors"
          >
            <LogOut size={16} /> {t("nav_logout")}
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-foreground/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <header className="bg-card border-b px-4 sm:px-6 py-4 flex items-center justify-between sticky top-0 z-20 gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden w-10 h-10 rounded-xl bg-muted flex items-center justify-center"
              aria-label={tr("فتح قائمة الإدارة", "Open admin menu")}
            >
              <Menu size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="font-extrabold text-lg leading-tight truncate">
                {currentTabLabel}
              </h1>
              <p className="text-xs text-muted-foreground truncate">
                {currentTabDescription}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={refreshAdminData}
              disabled={refreshing}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary text-secondary-foreground text-xs font-bold disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={refreshing ? "animate-spin" : ""}
              />
              {isArabic ? "تحديث" : "Refresh"}
            </button>
            <AppHeaderControls />
            <NotificationBell />
            <div className="w-9 h-9 rounded-full bg-primary/10 text-primary hidden sm:flex items-center justify-center text-sm font-bold">
              {user?.name?.charAt(0) || "A"}
            </div>
            <span className="text-sm font-medium hidden sm:block">
              {user?.name}
            </span>
          </div>
        </header>

        <div className="p-4 sm:p-6 space-y-6">
          {dataProblemCount > 0 && activeTab === "overview" && (
            <ErrorPanel
              message={
                isArabic
                  ? `${dataProblemCount} قسم يحتاج إعادة تحميل أو مراجعة صلاحيات.`
                  : `${dataProblemCount} section needs a reload or permission review.`
              }
              onRetry={refreshAdminData}
            />
          )}

          {/* Overview Tab */}
          {activeTab === "overview" && (
            <div className="space-y-6 animate-fade-in">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {overviewStats.map((s, i) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => openTab(s.tab)}
                    className="text-start h-full"
                  >
                    <StatCard
                      label={s.label}
                      value={s.value}
                      icon={s.icon}
                      color={s.color}
                      index={i}
                    />
                  </button>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-3">
                {sidebarLinks
                  .flatMap((s) => s.items)
                  .filter(
                    (item) =>
                      item.tab !== "overview" && item.tab !== "password",
                  )
                  .map((item) => (
                    <button
                      key={item.tab}
                      type="button"
                      onClick={() => openTab(item.tab)}
                      className="card-base p-5 text-start hover:border-primary/30"
                    >
                      <div className="flex items-start gap-3">
                        <div className="icon-box bg-primary/10 text-primary">
                          <item.icon size={18} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-extrabold">{item.label}</div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {item.description}
                          </p>
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-primary mt-3">
                            {isArabic ? "فتح القسم" : "Open section"}{" "}
                            <ChevronLeft size={13} className="ltr:rotate-180" />
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {/* Stats — show on sales tab */}
          {activeTab === "sales" && <SalesHub />}

          {/* Teachers Tab */}
          {activeTab === "teachers" && (
            <div className="space-y-4 animate-fade-in">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="relative flex-1 max-w-md min-w-[200px]">
                  <Search
                    size={16}
                    className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    value={teacherSearch}
                    onChange={(e) => {
                      setTeacherSearch(e.target.value);
                      setTeacherPage(0);
                    }}
                    placeholder={t("admin_search_placeholder")}
                    className="input-base !ps-10 !py-2.5 text-sm"
                  />
                </div>
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setShowAddTeacher(true)}
                  className="btn-primary !py-2.5 text-sm flex items-center gap-2"
                >
                  <UserPlus size={16} /> {tr("إضافة معلم", "Add tutor")}
                </motion.button>
              </div>

              {dataErrors.teachers ? (
                <ErrorPanel
                  message={dataErrors.teachers}
                  onRetry={fetchTeachers}
                />
              ) : loading ? (
                <LoadingPanel />
              ) : filteredTeachers.length === 0 ? (
                <EmptyPanel
                  icon={GraduationCap}
                  title={
                    teacherSearch
                      ? t("no_results")
                      : t("no_teachers_registered")
                  }
                  description={
                    isArabic
                      ? "يمكن إضافة معلم جديد من الزر بالأعلى."
                      : "Add a new teacher from the button above."
                  }
                />
              ) : (
                <div className="card-base overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/60">
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {t("th_teacher")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {t("th_university")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {t("th_subjects")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {t("th_status")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {t("th_actions")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredTeachers
                          .slice(
                            teacherPage * TEACHERS_PER_PAGE,
                            (teacherPage + 1) * TEACHERS_PER_PAGE,
                          )
                          .map((tc) => (
                            <tr
                              key={tc.user_id}
                              className="border-t hover:bg-secondary/30 transition-colors"
                            >
                              <td className="p-4">
                                <div className="flex items-center gap-3">
                                  <div className="icon-box bg-primary/10">
                                    <GraduationCap
                                      size={18}
                                      className="text-primary"
                                    />
                                  </div>
                                  <div className="font-bold text-sm">
                                    {resolveDisplayName(
                                      lang === "en" ? "en" : "ar",
                                      tc.full_name,
                                      tc.full_name_en,
                                      "—",
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="p-4 text-muted-foreground text-sm">
                                {tc.university || "—"}
                              </td>
                              <td className="p-4">
                                <div className="flex gap-1.5 flex-wrap">
                                  {tc.subjects.length > 0 ? (
                                    tc.subjects.slice(0, 2).map((s, i) => (
                                      <span
                                        key={i}
                                        className="tag-outline text-[0.7rem]"
                                      >
                                        {s}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-muted-foreground text-xs">
                                      —
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-4">
                                {tc.verified ? (
                                  <span className="text-xs bg-success/10 text-success px-2.5 py-1 rounded-full font-semibold">
                                    {t("teacher_verified")}
                                  </span>
                                ) : (
                                  <span className="text-xs bg-warning/10 text-warning px-2.5 py-1 rounded-full font-semibold">
                                    {t("admin_under_review")}
                                  </span>
                                )}
                              </td>
                              <td className="p-4">
                                <div className="flex gap-2">
                                  {!tc.verified && (
                                    <button
                                      onClick={() => handleVerify(tc.user_id)}
                                      className="text-xs bg-success/10 text-success px-3 py-1.5 rounded-lg font-semibold hover:bg-success/20 transition-colors"
                                    >
                                      {t("admin_verify")}
                                    </button>
                                  )}
                                  <button
                                    onClick={() => openEditTeacher(tc)}
                                    className="text-xs bg-primary/10 text-primary px-3 py-1.5 rounded-lg font-semibold hover:bg-primary/20 transition-colors"
                                  >
                                    {tr("تعديل", "Edit")}
                                  </button>
                                  <button
                                    onClick={() =>
                                      handleDeleteTeacher(tc.user_id)
                                    }
                                    className="text-xs bg-destructive/10 text-destructive px-3 py-1.5 rounded-lg font-semibold hover:bg-destructive/20 transition-colors"
                                  >
                                    {t("admin_delete")}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  {filteredTeachers.length > TEACHERS_PER_PAGE && (
                    <div className="flex items-center justify-between px-4 py-3 border-t">
                      <span className="text-xs text-muted-foreground">
                        {t("page_label")} {teacherPage + 1} {t("page_of")}{" "}
                        {Math.ceil(filteredTeachers.length / TEACHERS_PER_PAGE)}
                      </span>
                      <div className="flex gap-2">
                        <button
                          onClick={() =>
                            setTeacherPage((p) => Math.max(0, p - 1))
                          }
                          disabled={teacherPage === 0}
                          className="px-3 py-1.5 rounded-lg bg-secondary text-xs font-bold disabled:opacity-40 flex items-center gap-1 hover:bg-secondary/80"
                        >
                          <ChevronRight size={14} className="ltr:rotate-180" />{" "}
                          {t("page_prev")}
                        </button>
                        <button
                          onClick={() =>
                            setTeacherPage((p) =>
                              Math.min(
                                Math.ceil(
                                  filteredTeachers.length / TEACHERS_PER_PAGE,
                                ) - 1,
                                p + 1,
                              ),
                            )
                          }
                          disabled={
                            teacherPage >=
                            Math.ceil(
                              filteredTeachers.length / TEACHERS_PER_PAGE,
                            ) -
                              1
                          }
                          className="px-3 py-1.5 rounded-lg bg-secondary text-xs font-bold disabled:opacity-40 flex items-center gap-1 hover:bg-secondary/80"
                        >
                          {t("page_next")}{" "}
                          <ChevronLeft size={14} className="ltr:rotate-180" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Invoices & Reports Tab */}
          {activeTab === "invoices" && (
            <div className="animate-fade-in">
              <AdminInvoices />
            </div>
          )}

          {/* Teacher Finances Tab */}
          {activeTab === "finance" && (
            <div className="animate-fade-in">
              <AdminTeacherFinance />
            </div>
          )}

          {activeTab === "applications" && (
            <div className="animate-fade-in">
              <AdminTutorApplications />
            </div>
          )}

          {activeTab === "diagnostics" && (
            <div className="animate-fade-in space-y-6">
              <AdminDriveRecordings />
              <AdminAutomationDiagnostics />
            </div>
          )}

          {/* Courses Tab */}
          {activeTab === "courses" && (
            <div className="animate-fade-in">
              <AdminCourses />
            </div>
          )}

          {activeTab === "igcse" && (
            <div className="animate-fade-in">
              <AdminIgcse />
            </div>
          )}

          {activeTab === "shared" && <AdminSharedLectures />}
          {activeTab === "leads" && <AdminLeads />}

          {/* Lectures Tab */}
          {activeTab === "lectures" && (
            <div className="space-y-4 animate-fade-in">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="relative flex-1 max-w-md min-w-[200px]">
                  <Search
                    size={16}
                    className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    value={lectureSearch}
                    onChange={(e) => setLectureSearch(e.target.value)}
                    placeholder={t("admin_search_placeholder")}
                    className="input-base !ps-10 !py-2.5 text-sm"
                  />
                </div>
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setShowAddLecture(true)}
                  className="btn-primary !py-2.5 text-sm flex items-center gap-2"
                >
                  <Plus size={16} /> {tr("إضافة محاضرة", "Add lecture")}
                </motion.button>
              </div>

              {dataErrors.lectures ? (
                <ErrorPanel
                  message={dataErrors.lectures}
                  onRetry={fetchLectures}
                />
              ) : lecturesLoading ? (
                <LoadingPanel />
              ) : filteredLectures.length === 0 ? (
                <EmptyPanel
                  icon={BookOpen}
                  title={
                    lectureSearch
                      ? isArabic
                        ? "لا توجد نتائج"
                        : "No results"
                      : isArabic
                        ? "لا توجد محاضرات بعد"
                        : "No lectures yet"
                  }
                  description={
                    isArabic
                      ? "يمكن إضافة محاضرة جديدة من الزر بالأعلى."
                      : "Add a new lecture from the button above."
                  }
                />
              ) : (
                <div className="card-base overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/60">
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("المحاضرة", "Lecture")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("المادة", "Subject")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("المعلم", "Tutor")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("الطالب", "Student")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("المحتوى", "Content")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("الإجراءات", "Actions")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLectures.map((l) => (
                          <tr
                            key={l.id}
                            className="border-t hover:bg-secondary/30 transition-colors"
                          >
                            <td className="p-4 font-bold text-sm">{l.title}</td>
                            <td className="p-4 text-muted-foreground text-sm">
                              {l.subject || "—"}
                            </td>
                            <td className="p-4 text-sm">{l.teacher_name}</td>
                            <td className="p-4 text-sm">{l.student_name}</td>
                            <td className="p-4">
                              <div className="flex gap-2">
                                {(l.video_url || l.bunny_video_id) && (
                                  <span className="text-xs bg-primary/10 text-primary px-2 py-1 rounded-full font-semibold flex items-center gap-1">
                                    <Video size={10} /> {tr("فيديو", "Video")}
                                  </span>
                                )}
                                {l.pdf_url && (
                                  <span className="text-xs bg-destructive/10 text-destructive px-2 py-1 rounded-full font-semibold flex items-center gap-1">
                                    <FileText size={10} /> PDF
                                  </span>
                                )}
                                {!l.video_url &&
                                  !l.bunny_video_id &&
                                  !l.pdf_url && (
                                    <span className="text-muted-foreground text-xs">
                                      —
                                    </span>
                                  )}
                              </div>
                            </td>
                            <td className="p-4">
                              <div className="flex gap-2">
                                <button
                                  onClick={() => {
                                    setEditLecture(l);
                                    setEditVideoFile(null);
                                    setEditPdfFile(null);
                                  }}
                                  className="text-xs bg-primary/10 text-primary px-3 py-1.5 rounded-lg font-semibold hover:bg-primary/20 transition-colors flex items-center gap-1"
                                >
                                  <Upload size={10} /> {tr("تعديل", "Edit")}
                                </button>
                                <button
                                  onClick={() => handleDeleteLecture(l.id)}
                                  className="text-xs bg-destructive/10 text-destructive px-3 py-1.5 rounded-lg font-semibold hover:bg-destructive/20 transition-colors"
                                >
                                  {tr("حذف", "Delete")}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Teacher Availability Tab */}
          {activeTab === "availability" && (
            <div className="space-y-4 animate-fade-in">
              {dataErrors.availability ? (
                <ErrorPanel
                  message={dataErrors.availability}
                  onRetry={fetchTeacherAvailability}
                />
              ) : availabilityLoading ? (
                <LoadingPanel />
              ) : Object.keys(availabilityByTeacher).length === 0 ? (
                <EmptyPanel
                  icon={Clock}
                  title={
                    isArabic
                      ? "لا توجد مواعيد متاحة من المعلمين"
                      : "No teacher availability yet"
                  }
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {Object.entries(availabilityByTeacher).map(
                    ([teacherId, { name, slots }]) => (
                      <motion.div
                        key={teacherId}
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="card-base p-5"
                      >
                        <div className="flex items-center gap-3 mb-4">
                          <div className="icon-box bg-primary/10">
                            <GraduationCap size={18} className="text-primary" />
                          </div>
                          <h4 className="font-bold">{name}</h4>
                        </div>
                        <div className="space-y-2">
                          {slots.map((slot) => (
                            <div
                              key={slot.id}
                              className="flex items-center justify-between p-3 bg-secondary rounded-xl text-sm"
                            >
                              <div className="flex items-center gap-2">
                                <Calendar size={14} className="text-primary" />
                                <span className="font-medium">
                                  {DAYS[slot.day_of_week]}
                                </span>
                              </div>
                              <span className="text-muted-foreground">
                                {slot.start_time.slice(0, 5)} -{" "}
                                {slot.end_time.slice(0, 5)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    ),
                  )}
                </div>
              )}
            </div>
          )}

          {/* Students Tab */}
          {activeTab === "students" && (
            <div className="space-y-4 animate-fade-in">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="relative flex-1 max-w-md min-w-[200px]">
                  <Search
                    size={16}
                    className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder={tr(
                      "ابحث بالاسم أو البريد أو رقم الواتساب",
                      "Search by name, email or WhatsApp number",
                    )}
                    className="input-base !ps-10 !py-2.5 text-sm"
                  />
                </div>
                <span className="text-sm text-muted-foreground font-bold">
                  {filteredStudents.length} {tr("طالب", "students")}
                </span>
              </div>

              {dataErrors.students ? (
                <ErrorPanel
                  message={dataErrors.students}
                  onRetry={fetchStudents}
                />
              ) : studentsLoading ? (
                <LoadingPanel />
              ) : filteredStudents.length === 0 ? (
                <EmptyPanel
                  icon={Users}
                  title={
                    studentSearch
                      ? t("no_results")
                      : isArabic
                        ? "لا يوجد طلاب مسجّلون"
                        : "No registered students"
                  }
                />
              ) : (
                <div className="card-base overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/60">
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("الطالب", "Student")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("البريد الإلكتروني", "Email")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("واتساب", "WhatsApp")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("الدولة", "Country")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("المنطقة الزمنية", "Time zone")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("حالة الحساب", "Account status")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("آخر دخول", "Last sign-in")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("تاريخ التسجيل", "Signed up")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredStudents.map((st) => (
                          <tr
                            key={st.user_id}
                            className="border-t hover:bg-secondary/30 transition-colors"
                          >
                            <td className="p-4">
                              <div className="flex items-center gap-3">
                                <div className="icon-box bg-warning/10">
                                  <User size={18} className="text-warning" />
                                </div>
                                <div className="font-bold text-sm">
                                  {resolveDisplayName(
                                    lang === "en" ? "en" : "ar",
                                    st.full_name,
                                    st.full_name_en,
                                    "—",
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="p-4 text-muted-foreground text-sm">
                              {st.email ? (
                                <a
                                  href={`mailto:${st.email}`}
                                  className="text-primary hover:underline font-medium break-all"
                                  dir="ltr"
                                >
                                  {st.email}
                                </a>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="p-4 text-muted-foreground text-sm">
                              {st.phone ? (
                                <a
                                  href={`https://wa.me/${st.phone.replace(/[^0-9]/g, "")}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-primary hover:underline font-medium"
                                  dir="ltr"
                                >
                                  {st.phone}
                                </a>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="p-4 text-muted-foreground text-sm">
                              {st.country || "—"}
                            </td>
                            <td
                              className="p-4 text-muted-foreground text-sm"
                              dir="ltr"
                            >
                              {st.timezone || "—"}
                            </td>
                            <td className="p-4">
                              <div className="flex flex-col gap-1">
                                {st.email_verified ? (
                                  <span className="text-[10px] bg-success/10 text-success px-2 py-0.5 rounded-full font-semibold w-fit">
                                    {tr("بريد مُؤكَّد", "Email verified")}
                                  </span>
                                ) : (
                                  <span className="text-[10px] bg-warning/10 text-warning px-2 py-0.5 rounded-full font-semibold w-fit">
                                    {tr("بريد غير مُؤكَّد", "Email unverified")}
                                  </span>
                                )}
                                {st.welcome_whatsapp_sent_at ? (
                                  <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full font-semibold w-fit">
                                    {tr("واتساب مُرسَل", "WhatsApp sent")}
                                  </span>
                                ) : (
                                  <span className="text-[10px] bg-muted text-muted-foreground px-2 py-0.5 rounded-full font-semibold w-fit">
                                    {tr(
                                      "واتساب غير مُرسَل",
                                      "WhatsApp not sent",
                                    )}
                                  </span>
                                )}
                                {st.onboarding_completed ? (
                                  <span className="text-[10px] bg-success/10 text-success px-2 py-0.5 rounded-full font-semibold w-fit">
                                    {tr("اكتمل الإعداد", "Setup complete")}
                                  </span>
                                ) : (
                                  <span className="text-[10px] bg-muted text-muted-foreground px-2 py-0.5 rounded-full font-semibold w-fit">
                                    {tr("إعداد غير مكتمل", "Setup incomplete")}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td
                              className="p-4 text-muted-foreground text-xs"
                              dir="ltr"
                            >
                              {st.last_sign_in_at
                                ? new Date(
                                    st.last_sign_in_at,
                                  ).toLocaleDateString(
                                    lang === "en" ? "en-GB" : "ar-EG",
                                  )
                                : "—"}
                            </td>
                            <td className="p-4 text-muted-foreground text-xs">
                              {new Date(st.created_at).toLocaleDateString(
                                lang === "en" ? "en-GB" : "ar-EG",
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Admins Tab */}
          {activeTab === "admins" && (
            <div className="space-y-4 animate-fade-in">
              <div className="flex justify-end">
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setShowAddAdmin(true)}
                  className="btn-primary !py-2.5 text-sm flex items-center gap-2"
                >
                  <Shield size={16} /> {tr("إضافة مشرف", "Add moderator")}
                </motion.button>
              </div>
              {dataErrors.admins ? (
                <ErrorPanel message={dataErrors.admins} onRetry={fetchAdmins} />
              ) : adminsLoading ? (
                <LoadingPanel />
              ) : admins.length === 0 ? (
                <EmptyPanel
                  icon={Shield}
                  title={isArabic ? "لا يوجد مدراء" : "No admins found"}
                />
              ) : (
                <div className="card-base overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/60">
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("المدير", "Admin")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("معرّف المستخدم", "User ID")}
                          </th>
                          <th className="text-start p-4 font-bold text-muted-foreground text-xs">
                            {tr("الحالة", "Status")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {admins.map((admin) => (
                          <tr
                            key={admin.user_id}
                            className="border-t hover:bg-secondary/30 transition-colors"
                          >
                            <td className="p-4">
                              <div className="flex items-center gap-3">
                                <div className="icon-box bg-primary/10">
                                  <Shield size={18} className="text-primary" />
                                </div>
                                <div className="font-bold text-sm">
                                  {admin.full_name ||
                                    tr("مدير بدون اسم", "Unnamed admin")}
                                </div>
                              </div>
                            </td>
                            <td className="p-4 text-muted-foreground text-xs font-mono">
                              {admin.user_id.slice(0, 8)}...
                            </td>
                            <td className="p-4">
                              <span className="text-xs bg-success/10 text-success px-2.5 py-1 rounded-full font-semibold">
                                {tr("مدير نشط", "Active admin")}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Password Change Tab */}
          {activeTab === "password" && (
            <div className="card-base p-6 animate-fade-in max-w-lg">
              <h3 className="font-extrabold text-lg mb-6">
                {t("dash_change_password")}
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-bold mb-1.5">
                    {t("dash_current_password")}
                  </label>
                  <input
                    type="password"
                    value={pwForm.current}
                    onChange={(e) =>
                      setPwForm((f) => ({ ...f, current: e.target.value }))
                    }
                    className="input-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold mb-1.5">
                    {t("dash_new_password")}
                  </label>
                  <input
                    type="password"
                    value={pwForm.newPw}
                    onChange={(e) =>
                      setPwForm((f) => ({ ...f, newPw: e.target.value }))
                    }
                    className="input-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold mb-1.5">
                    {t("register_confirm")}
                  </label>
                  <input
                    type="password"
                    value={pwForm.confirm}
                    onChange={(e) =>
                      setPwForm((f) => ({ ...f, confirm: e.target.value }))
                    }
                    className="input-base"
                  />
                </div>
                <button
                  onClick={handleChangePassword}
                  disabled={pwSaving}
                  className="btn-primary flex items-center gap-2 disabled:opacity-50"
                >
                  {pwSaving && <Loader2 size={14} className="animate-spin" />}
                  {t("dash_update_password")}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ===== Add Lecture Modal ===== */}
      {showAddLecture && (
        <ModalWrapper onClose={() => setShowAddLecture(false)}>
          <div className="flex items-center justify-between p-5 border-b">
            <h3 className="font-extrabold text-lg">
              {tr("إضافة محاضرة جديدة", "Add a new lecture")}
            </h3>
            <button
              onClick={() => setShowAddLecture(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X size={20} />
            </button>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("اسم المحاضرة *", "Lecture name *")}
              </label>
              <input
                value={lectureForm.title}
                onChange={(e) =>
                  setLectureForm((f) => ({ ...f, title: e.target.value }))
                }
                className="input-base"
                placeholder={tr(
                  "مثال: مقدمة في التفاضل",
                  "e.g. Introduction to calculus",
                )}
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("المادة", "Subject")}
              </label>
              <input
                value={lectureForm.subject}
                onChange={(e) =>
                  setLectureForm((f) => ({ ...f, subject: e.target.value }))
                }
                className="input-base"
                placeholder={tr("مثال: الرياضيات", "e.g. Mathematics")}
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("المعلم *", "Tutor *")}
              </label>
              <select
                value={lectureForm.teacher_id}
                onChange={(e) =>
                  setLectureForm((f) => ({ ...f, teacher_id: e.target.value }))
                }
                className="input-base"
              >
                <option value="">{tr("اختر المعلم", "Choose a tutor")}</option>
                {teacherProfilesList.map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.full_name || p.user_id}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("الطالب *", "Student *")}
              </label>
              <select
                value={lectureForm.student_id}
                onChange={(e) =>
                  setLectureForm((f) => ({ ...f, student_id: e.target.value }))
                }
                className="input-base"
              >
                <option value="">
                  {tr("اختر الطالب", "Choose a student")}
                </option>
                {studentProfilesList.map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.full_name || p.user_id}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {tr("فيديو المحاضرة", "Lecture video")}
                </label>
                <input
                  ref={videoRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                />
                <button
                  onClick={() => videoRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed rounded-xl text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  <Upload size={16} />
                  {videoFile
                    ? videoFile.name.slice(0, 20)
                    : tr("رفع فيديو", "Upload video")}
                </button>
              </div>
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {tr("ملف PDF", "PDF file")}
                </label>
                <input
                  ref={pdfRef}
                  type="file"
                  accept=".pdf"
                  className="hidden"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                />
                <button
                  onClick={() => pdfRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed rounded-xl text-sm text-muted-foreground hover:border-destructive hover:text-destructive transition-colors"
                >
                  <FileText size={16} />
                  {pdfFile
                    ? pdfFile.name.slice(0, 20)
                    : tr("رفع PDF", "Upload PDF")}
                </button>
              </div>
            </div>
            <button
              onClick={handleAddLecture}
              disabled={uploading}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {uploading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />{" "}
                  {videoFile && uploadProgress > 0
                    ? `${tr("رفع الفيديو", "Uploading video")} ${uploadProgress}%`
                    : tr("جاري الرفع...", "Uploading...")}
                </>
              ) : (
                <>
                  <Plus size={16} /> {tr("إضافة المحاضرة", "Add lecture")}
                </>
              )}
            </button>
            {videoFile && (
              <p className="text-xs text-muted-foreground text-center">
                {tr(
                  "🔒 الفيديو سيتم تشفيره تلقائياً ورفعه على Bunny.net Stream مع حماية ضد التحميل وعلامة مائية لكل طالب",
                  "🔒 The video is encrypted automatically and uploaded to Bunny.net Stream with download protection and a per-student watermark",
                )}
              </p>
            )}
          </div>
        </ModalWrapper>
      )}

      {/* ===== Edit Lecture Modal ===== */}
      {editLecture && (
        <ModalWrapper onClose={() => setEditLecture(null)}>
          <div className="flex items-center justify-between p-5 border-b">
            <h3 className="font-extrabold text-lg">
              {tr("تعديل محاضرة:", "Edit lecture:")} {editLecture.title}
            </h3>
            <button
              onClick={() => setEditLecture(null)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X size={20} />
            </button>
          </div>
          <div className="p-5 space-y-4">
            <div className="text-sm text-muted-foreground space-y-1">
              <p>
                {tr("المادة:", "Subject:")}{" "}
                <span className="font-bold text-foreground">
                  {editLecture.subject || "—"}
                </span>
              </p>
              <p>
                {tr("المعلم:", "Tutor:")}{" "}
                <span className="font-bold text-foreground">
                  {editLecture.teacher_name || "—"}
                </span>
              </p>
              <p>
                {tr("الطالب:", "Student:")}{" "}
                <span className="font-bold text-foreground">
                  {editLecture.student_name || "—"}
                </span>
              </p>
            </div>
            <div className="border-t pt-4 space-y-3">
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {tr("فيديو المحاضرة", "Lecture video")}{" "}
                  {(editLecture.video_url || editLecture.bunny_video_id) && (
                    <span className="text-success text-xs font-normal">
                      {tr("(يوجد فيديو حالياً)", "(a video is attached)")}
                    </span>
                  )}
                </label>
                <input
                  ref={editVideoRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) =>
                    setEditVideoFile(e.target.files?.[0] || null)
                  }
                />
                <button
                  onClick={() => editVideoRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed rounded-xl text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  <Upload size={16} />
                  {editVideoFile
                    ? editVideoFile.name.slice(0, 30)
                    : editLecture.video_url || editLecture.bunny_video_id
                      ? tr("استبدال الفيديو", "Replace video")
                      : tr("رفع فيديو", "Upload video")}
                </button>
              </div>
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {tr("ملف PDF", "PDF file")}{" "}
                  {editLecture.pdf_url && (
                    <span className="text-success text-xs font-normal">
                      {tr("(يوجد ملف حالياً)", "(a file is attached)")}
                    </span>
                  )}
                </label>
                <input
                  ref={editPdfRef}
                  type="file"
                  accept=".pdf"
                  className="hidden"
                  onChange={(e) => setEditPdfFile(e.target.files?.[0] || null)}
                />
                <button
                  onClick={() => editPdfRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed rounded-xl text-sm text-muted-foreground hover:border-destructive hover:text-destructive transition-colors"
                >
                  <FileText size={16} />
                  {editPdfFile
                    ? editPdfFile.name.slice(0, 30)
                    : editLecture.pdf_url
                      ? tr("استبدال PDF", "Replace PDF")
                      : tr("رفع PDF", "Upload PDF")}
                </button>
              </div>
            </div>
            <button
              onClick={handleEditLecture}
              disabled={editUploading || (!editVideoFile && !editPdfFile)}
              className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {editUploading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />{" "}
                  {editVideoFile && editUploadProgress > 0
                    ? `${tr("رفع الفيديو", "Uploading video")} ${editUploadProgress}%`
                    : tr("جاري الرفع...", "Uploading...")}
                </>
              ) : (
                <>
                  <Upload size={16} /> {tr("حفظ التعديلات", "Save changes")}
                </>
              )}
            </button>
          </div>
        </ModalWrapper>
      )}

      {/* ===== Edit Teacher Modal ===== */}
      {editTeacher && (
        <ModalWrapper onClose={() => setEditTeacher(null)}>
          <div className="flex items-center justify-between p-5 border-b">
            <h3 className="font-extrabold text-lg">
              {tr("تعديل بيانات المعلم", "Edit tutor details")}
            </h3>
            <button
              onClick={() => setEditTeacher(null)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X size={20} />
            </button>
          </div>
          <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
            <div className="flex items-center gap-4 p-4 rounded-xl border-2 border-border">
              {editTeacherForm.avatar_url ? (
                <img
                  src={editTeacherForm.avatar_url}
                  alt={tr("صورة المعلم", "Tutor photo")}
                  width={72}
                  height={72}
                  className="w-[72px] h-[72px] rounded-2xl object-cover border border-border"
                />
              ) : (
                <div className="w-[72px] h-[72px] rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-black">
                  ؟
                </div>
              )}
              <div className="flex-1 space-y-2">
                <label className="block text-sm font-bold">
                  {tr("الصورة الشخصية", "Profile photo")}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="btn-ghost text-sm px-3 py-2 cursor-pointer">
                    {uploadingAvatar
                      ? tr("جاري الرفع...", "Uploading...")
                      : tr("رفع صورة", "Upload photo")}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingAvatar}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file || !editTeacher) return;
                        setUploadingAvatar(true);
                        try {
                          const url = await uploadTeacherAvatar(
                            file,
                            editTeacher.user_id,
                          );
                          setEditTeacherForm((f) => ({
                            ...f,
                            avatar_url: url,
                          }));
                          toast.success(
                            tr(
                              "تم رفع الصورة — لا تنسَ الحفظ",
                              "Photo uploaded — don't forget to save",
                            ),
                          );
                        } catch (err) {
                          toast.error(
                            err instanceof Error
                              ? err.message
                              : tr(
                                  "تعذر رفع الصورة",
                                  "Couldn't upload the photo",
                                ),
                          );
                        }
                        setUploadingAvatar(false);
                      }}
                    />
                  </label>
                  {editTeacherForm.avatar_url && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditTeacherForm((f) => ({ ...f, avatar_url: "" }))
                      }
                      className="btn-ghost text-sm px-3 py-2 text-destructive"
                    >
                      {tr("إزالة الصورة", "Remove photo")}
                    </button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "تظهر هذه الصورة في صفحة المعلمين وملفه الشخصي.",
                    "This photo shows on the tutors page and the tutor's profile.",
                  )}
                </p>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-sm font-bold mb-1.5">
                  {tr("اسم المعلم", "Tutor name")}
                </label>
                {/* Saved exactly as typed: no automatic transliteration. */}
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      {tr("الاسم (عربي)", "Name (Arabic)")}
                    </label>
                    <input
                      value={editTeacherForm.full_name}
                      onChange={(e) =>
                        setEditTeacherForm((f) => ({
                          ...f,
                          full_name: e.target.value,
                        }))
                      }
                      className="input-base"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      {tr("الاسم (إنجليزي)", "Name (English)")}
                    </label>
                    <input
                      dir="ltr"
                      value={editTeacherForm.full_name_en}
                      onChange={(e) =>
                        setEditTeacherForm((f) => ({
                          ...f,
                          full_name_en: e.target.value,
                        }))
                      }
                      className="input-base"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-1.5">
                  {tr(
                    "لو سبت خانة فاضية، الاسم التاني بيظهر زي ما هو في اللغتين.",
                    "If one is empty, the other name shows as written in both languages.",
                  )}
                </p>
              </div>

              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {tr("رقم الهاتف", "Phone number")}
                </label>
                <input
                  dir="ltr"
                  value={editTeacherForm.phone}
                  onChange={(e) =>
                    setEditTeacherForm((f) => ({ ...f, phone: e.target.value }))
                  }
                  className="input-base"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {tr("سعر الساعة", "Hourly rate")}
                </label>
                <input
                  dir="ltr"
                  type="number"
                  min="0"
                  value={editTeacherForm.price}
                  onChange={(e) =>
                    setEditTeacherForm((f) => ({ ...f, price: e.target.value }))
                  }
                  className="input-base"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {tr("الجامعة (عربي)", "University (Arabic)")}
                </label>
                <input
                  value={editTeacherForm.university}
                  onChange={(e) =>
                    setEditTeacherForm((f) => ({
                      ...f,
                      university: e.target.value,
                    }))
                  }
                  className="input-base"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {tr("الجامعة (إنجليزي)", "University (English)")}
                </label>
                <input
                  dir="ltr"
                  value={editTeacherForm.university_en}
                  onChange={(e) =>
                    setEditTeacherForm((f) => ({
                      ...f,
                      university_en: e.target.value,
                    }))
                  }
                  className="input-base"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-sm font-bold mb-1.5">
                  {tr("المجال التخصصي", "Field of specialization")}
                </label>
                <select
                  className="input-base"
                  value={
                    editTeacherForm.major === ""
                      ? ""
                      : MAJORS.some((m) => m.ar === editTeacherForm.major)
                        ? editTeacherForm.major
                        : "__custom__"
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "") {
                      setEditTeacherForm((f) => ({
                        ...f,
                        major: "",
                        major_en: "",
                      }));
                      return;
                    }
                    if (v === "__custom__") {
                      setEditTeacherForm((f) => ({
                        ...f,
                        major: " ",
                        major_en: "",
                      }));
                      return;
                    }
                    const m = MAJORS.find((x) => x.ar === v)!;
                    setEditTeacherForm((f) => ({
                      ...f,
                      major: m.ar,
                      major_en: m.en,
                    }));
                  }}
                >
                  <option value="">{tr("— بدون تحديد —", "— None —")}</option>
                  {MAJORS.map((m) => (
                    <option key={m.ar} value={m.ar}>
                      {m.ar} / {m.en}
                    </option>
                  ))}
                  <option value="__custom__">
                    {tr("أخرى (كتابة يدوية)", "Other (type it in)")}
                  </option>
                </select>
                {editTeacherForm.major !== "" &&
                  !MAJORS.some((m) => m.ar === editTeacherForm.major) && (
                    <div className="grid sm:grid-cols-2 gap-3 mt-3">
                      <input
                        value={editTeacherForm.major.trim()}
                        onChange={(e) =>
                          setEditTeacherForm((f) => ({
                            ...f,
                            major: e.target.value,
                          }))
                        }
                        placeholder={tr(
                          "التخصص بالعربي",
                          "Specialization in Arabic",
                        )}
                        className="input-base"
                      />
                      <input
                        dir="ltr"
                        value={editTeacherForm.major_en}
                        onChange={(e) =>
                          setEditTeacherForm((f) => ({
                            ...f,
                            major_en: e.target.value,
                          }))
                        }
                        placeholder="Specialization in English"
                        className="input-base"
                      />
                    </div>
                  )}
              </div>
            </div>

            <TeacherCoursesPicker
              valueAr={editTeacherForm.subjects
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)}
              valueEn={editTeacherForm.subjects_en
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)}
              onChange={(ar, en) =>
                setEditTeacherForm((f) => ({
                  ...f,
                  subjects: ar.join(", "),
                  subjects_en: en.join(", "),
                }))
              }
            />

            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("نبذة (عربي)", "Bio (Arabic)")}
              </label>
              <textarea
                rows={3}
                value={editTeacherForm.bio}
                onChange={(e) =>
                  setEditTeacherForm((f) => ({ ...f, bio: e.target.value }))
                }
                className="input-base resize-none"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("نبذة (إنجليزي)", "Bio (English)")}
              </label>
              <textarea
                dir="ltr"
                rows={3}
                value={editTeacherForm.bio_en}
                onChange={(e) =>
                  setEditTeacherForm((f) => ({ ...f, bio_en: e.target.value }))
                }
                className="input-base resize-none"
              />
            </div>
            {/* Bank details (read-only) */}
            <div className="p-4 rounded-xl border-2 border-border bg-muted/50">
              <h4 className="font-extrabold text-sm mb-3">
                {tr("البيانات البنكية والرصيد", "Bank details & balance")}
              </h4>
              {!editTeacherBank ? (
                <p className="text-xs text-muted-foreground">
                  {tr(
                    "لم يضف المعلم بياناته البنكية بعد",
                    "The tutor hasn't added bank details yet",
                  )}
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 text-sm">
                  {(
                    [
                      [
                        tr("صاحب الحساب", "Account holder"),
                        editTeacherBank.account_holder,
                      ],
                      [tr("البنك", "Bank"), editTeacherBank.bank_name],
                      [tr("الدولة", "Country"), editTeacherBank.country || "—"],
                      ["IBAN", editTeacherBank.iban || "—"],
                      [
                        tr("رقم الحساب", "Account number"),
                        editTeacherBank.account_number || "—",
                      ],
                      ["SWIFT", editTeacherBank.swift || "—"],
                      [
                        tr("الرصيد", "Balance"),
                        `${Number(editTeacherBank.balance || 0).toLocaleString(tr("ar-EG", "en-GB"))} EGP`,
                      ],
                    ] as [string, string][]
                  ).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex justify-between gap-2 rounded-lg bg-card px-3 py-2 border border-border"
                    >
                      <span className="text-xs text-muted-foreground">{k}</span>
                      <span className="font-bold text-xs truncate" dir="auto">
                        {v}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <label className="flex items-center gap-3 p-3 rounded-xl border-2 border-border cursor-pointer">
              <input
                type="checkbox"
                checked={editTeacherForm.verified}
                onChange={(e) =>
                  setEditTeacherForm((f) => ({
                    ...f,
                    verified: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-primary"
              />
              <span className="text-sm font-bold">
                {tr(
                  "معلم موثّق (يظهر للطلاب)",
                  "Verified tutor (shown to students)",
                )}
              </span>
            </label>
            <button
              onClick={handleSaveTeacher}
              disabled={savingTeacher}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {savingTeacher ? (
                <>
                  <Loader2 size={16} className="animate-spin" />{" "}
                  {tr("جاري الحفظ...", "Saving...")}
                </>
              ) : (
                tr("حفظ التعديلات", "Save changes")
              )}
            </button>
          </div>
        </ModalWrapper>
      )}

      {/* ===== Add Teacher Modal ===== */}
      {showAddTeacher && (
        <ModalWrapper onClose={() => setShowAddTeacher(false)}>
          <div className="flex items-center justify-between p-5 border-b">
            <h3 className="font-extrabold text-lg">
              {tr("إضافة معلم جديد", "Add a new tutor")}
            </h3>
            <button
              onClick={() => setShowAddTeacher(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X size={20} />
            </button>
          </div>
          <div className="p-5 space-y-4">
            <p className="text-muted-foreground text-sm">
              {tr(
                "أدخل بيانات المعلم لإنشاء حساب جديد.",
                "Enter the tutor's details to create a new account.",
              )}
            </p>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("الاسم الكامل *", "Full name *")}
              </label>
              <input
                value={teacherForm.full_name}
                onChange={(e) =>
                  setTeacherForm((f) => ({ ...f, full_name: e.target.value }))
                }
                className="input-base"
                placeholder={tr("مثال: أحمد محمد", "e.g. Ahmed Mohamed")}
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("البريد الإلكتروني *", "Email *")}
              </label>
              <input
                value={teacherForm.email}
                onChange={(e) =>
                  setTeacherForm((f) => ({ ...f, email: e.target.value }))
                }
                className="input-base"
                placeholder="example@email.com"
                type="email"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("كلمة المرور *", "Password *")}
              </label>
              <input
                value={teacherForm.password}
                onChange={(e) =>
                  setTeacherForm((f) => ({ ...f, password: e.target.value }))
                }
                className="input-base"
                placeholder={tr("كلمة مرور قوية", "A strong password")}
                type="password"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("الجامعة", "University")}
              </label>
              <input
                value={teacherForm.university}
                onChange={(e) =>
                  setTeacherForm((f) => ({ ...f, university: e.target.value }))
                }
                className="input-base"
                placeholder={tr(
                  "مثال: جامعة الملك سعود",
                  "e.g. King Saud University",
                )}
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("المواد (مفصولة بفاصلة)", "Subjects (comma-separated)")}
              </label>
              <input
                value={teacherForm.subjects}
                onChange={(e) =>
                  setTeacherForm((f) => ({ ...f, subjects: e.target.value }))
                }
                className="input-base"
                placeholder={tr(
                  "مثال: رياضيات, فيزياء, كيمياء",
                  "e.g. Math, Physics, Chemistry",
                )}
              />
            </div>
            <button
              onClick={handleAddTeacher}
              disabled={addingTeacher}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {addingTeacher ? (
                <>
                  <Loader2 size={16} className="animate-spin" />{" "}
                  {tr("جاري الإنشاء...", "Creating...")}
                </>
              ) : (
                <>
                  <UserPlus size={16} />{" "}
                  {tr("إنشاء حساب المعلم", "Create tutor account")}
                </>
              )}
            </button>
          </div>
        </ModalWrapper>
      )}

      {/* ===== Add Admin/Moderator Modal ===== */}
      {showAddAdmin && (
        <ModalWrapper onClose={() => setShowAddAdmin(false)}>
          <div className="flex items-center justify-between p-5 border-b">
            <h3 className="font-extrabold text-lg">
              {tr("إضافة مشرف / مدير", "Add moderator / admin")}
            </h3>
            <button
              onClick={() => setShowAddAdmin(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X size={20} />
            </button>
          </div>
          <div className="p-5 space-y-4">
            <p className="text-muted-foreground text-sm">
              {tr(
                "أدخل البريد الإلكتروني لمستخدم مسجّل لمنحه صلاحية الإشراف أو الإدارة.",
                "Enter a registered user's email to grant moderator or admin access.",
              )}
            </p>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("البريد الإلكتروني *", "Email *")}
              </label>
              <input
                value={addAdminEmail}
                onChange={(e) => setAddAdminEmail(e.target.value)}
                className="input-base"
                placeholder="example@email.com"
                type="email"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {tr("نوع الصلاحية", "Role")}
              </label>
              <div className="flex gap-3">
                <button
                  onClick={() => setAddAdminRole("moderator")}
                  className={`flex-1 p-3 rounded-xl border-2 text-sm font-bold transition-all ${addAdminRole === "moderator" ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground hover:border-muted-foreground"}`}
                >
                  {tr("مشرف", "Moderator")}
                </button>
                <button
                  onClick={() => setAddAdminRole("admin")}
                  className={`flex-1 p-3 rounded-xl border-2 text-sm font-bold transition-all ${addAdminRole === "admin" ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground hover:border-muted-foreground"}`}
                >
                  {tr("مدير", "Admin")}
                </button>
              </div>
            </div>
            <button
              onClick={handleAddAdmin}
              disabled={addingAdmin}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {addingAdmin ? (
                <>
                  <Loader2 size={16} className="animate-spin" />{" "}
                  {tr("جاري الإضافة...", "Adding...")}
                </>
              ) : (
                <>
                  <Shield size={16} /> {tr("إضافة الصلاحية", "Grant access")}
                </>
              )}
            </button>
          </div>
        </ModalWrapper>
      )}
    </div>
  );
};

export default Admin;
