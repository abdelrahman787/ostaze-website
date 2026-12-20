import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Loader2,
  ShoppingBag,
  Clock,
  CheckCircle,
  Users,
  UserCheck,
  Video,
  CreditCard,
  XCircle,
  Search,
  RefreshCw,
  Copy,
  Crown,
  ExternalLink,
  Link2,
  AlertCircle,
  Wallet,
  CalendarDays,
  MoreHorizontal,
  type LucideIcon,
} from "lucide-react";
import { motion } from "framer-motion";
import SessionCancelRefundDialog, {
  type RefundDialogMode,
} from "@/components/admin/SessionCancelRefundDialog";
import { createInstantMeeting } from "@/lib/instantMeeting";
import AdminPaymentLinks from "@/components/admin/AdminPaymentLinks";
import AdminSessionCredits from "@/components/admin/AdminSessionCredits";
import AdminZoomSessions from "@/components/admin/AdminZoomSessions";
import { createAdminPaymentLink } from "@/lib/adminPaymentLinks";
import BookingManager from "@/components/BookingManager";

interface SessionRequest {
  id: string;
  student_id: string;
  teacher_id: string | null;
  subject: string | null;
  preferred_date: string | null;
  preferred_time: string | null;
  notes: string | null;
  status: string;
  payment_state?: string | null;
  refund_status?: string | null;
  zoom_url: string | null;
  created_at: string;
  student_name?: string;
  teacher_name?: string;
}

interface TeacherOption {
  user_id: string;
  full_name: string | null;
}

type SubTab = "requests" | "links" | "zoom" | "credits" | "direct";
const SUB_TABS: SubTab[] = ["requests", "links", "zoom", "credits", "direct"];
const SUB_TAB_KEY = "ostaze_sales_tab";

/** Status filters that cover several statuses (the stat cards use these). */
const FILTER_GROUPS: Record<string, string[]> = {
  needs_action: ["pending", "paid_awaiting_assignment"],
  upcoming: ["assigned", "confirmed"],
};

interface RowAction {
  key: string;
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  href?: string;
  tone?: "success" | "danger";
  primary?: boolean;
  busy?: boolean;
  title?: string;
}

interface InstantMeetingResult {
  meetingId: number | null;
  hostLink: string | null;
  guestLink: string;
  passcode: string | null;
}

const SalesHub = () => {
  const { t, tr } = useLanguage();
  const [requests, setRequests] = useState<SessionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQ, setSearchQ] = useState("");
  const [subTab, setSubTabState] = useState<SubTab>("requests");
  const [openMenu, setOpenMenu] = useState<{
    id: string;
    rect: DOMRect;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Remember the last sub-section per browser (a convenience only).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SUB_TAB_KEY) as SubTab | null;
      if (saved && SUB_TABS.includes(saved)) setSubTabState(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);
  const setSubTab = (tab: SubTab) => {
    setSubTabState(tab);
    setOpenMenu(null);
    try {
      localStorage.setItem(SUB_TAB_KEY, tab);
    } catch {
      /* storage unavailable */
    }
  };

  // Close the row menu on outside click, scroll, resize or Escape.
  useEffect(() => {
    if (!openMenu) return;
    const close = (e: Event) => {
      if (e.type === "mousedown" && menuRef.current?.contains(e.target as Node))
        return;
      setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenMenu(null);
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  // Assignment modal
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [assignTeacherId, setAssignTeacherId] = useState("");
  const [assignZoom, setAssignZoom] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [zoomCreatingId, setZoomCreatingId] = useState<string | null>(null);
  const [linkCreatingId, setLinkCreatingId] = useState<string | null>(null);
  const [linksRefresh, setLinksRefresh] = useState(0);

  // Payment link for a site booking left unpaid; the server prices it and the
  // webhook moves the request to paid_awaiting_assignment.
  const handlePaymentLink = async (r: SessionRequest) => {
    const send = window.confirm(
      tr(
        "هيتعمل رابط دفع صالح 48 ساعة لهذا الحجز. تبعته للطالب على واتساب كمان؟",
        "A payment link valid for 48 hours will be created for this booking. Send it to the student on WhatsApp too?",
      ),
    );
    setLinkCreatingId(r.id);
    try {
      const result = await createAdminPaymentLink({
        kind: "session",
        sessionRequestId: r.id,
        expiresHours: 48,
        sendWhatsapp: send,
      });
      try {
        await navigator.clipboard.writeText(result.url);
      } catch {
        // clipboard may be blocked; the link is still listed below
      }
      if (send && result.whatsappError)
        toast.error(
          tr(
            `الرابط اتنسخ، بس الواتساب ما اتبعتش: ${result.whatsappError}`,
            `Link copied, but WhatsApp wasn't sent: ${result.whatsappError}`,
          ),
          { duration: 12000 },
        );
      else if (result.reused)
        toast.success(
          tr(
            "فيه رابط شغال للحجز ده بالفعل، واتنسخ.",
            "This booking already has an active link; it was copied.",
          ),
        );
      else
        toast.success(
          send
            ? tr(
                "اتعمل الرابط واتبعت للطالب واتساب",
                "Link created and sent to the student on WhatsApp",
              )
            : tr("اتعمل الرابط واتنسخ", "Link created and copied"),
        );
      setLinksRefresh((n) => n + 1);
    } catch (e) {
      toast.error((e as Error).message);
    }
    setLinkCreatingId(null);
  };
  const [instantMeeting, setInstantMeeting] =
    useState<InstantMeetingResult | null>(null);

  // True when the session's scheduled time (start + 45 min) has already passed.
  const sessionEnded = (r: SessionRequest) => {
    if (!r.preferred_date) return false;
    const start = new Date(
      `${r.preferred_date}T${r.preferred_time || "00:00"}`,
    );
    if (isNaN(start.getTime())) return false;
    return Date.now() > start.getTime() + 45 * 60 * 1000;
  };

  // Creates an instant Zoom meeting (admin-only server fn), then shows both
  // links so the admin can choose the host link and share the guest link.
  const handleInstantZoom = async (id: string) => {
    if (zoomCreatingId) return;
    setZoomCreatingId(id);
    try {
      const result = await createInstantMeeting();
      if (result.success && result.guest_link) {
        setInstantMeeting({
          meetingId: result.meeting_id ?? null,
          hostLink: result.host_link ?? null,
          guestLink: result.guest_link,
          passcode: result.passcode ?? null,
        });
      } else {
        toast.error(
          result.error ||
            tr("تعذر إنشاء الاجتماع.", "Couldn't create the meeting."),
        );
      }
    } catch {
      toast.error(
        tr(
          "حدث خطأ أثناء إنشاء الاجتماع. حاول مرة أخرى.",
          "Something went wrong creating the meeting. Try again.",
        ),
      );
    } finally {
      setZoomCreatingId(null);
    }
  };

  const copyMeetingLink = async (label: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(tr(`تم نسخ رابط ${label}`, `Copied the ${label} link`));
    } catch {
      toast.error(
        tr(
          "تعذر نسخ الرابط. حدده وانسخه يدوياً.",
          "Couldn't copy the link. Select it and copy by hand.",
        ),
      );
    }
  };
  const [dialog, setDialog] = useState<{
    mode: RefundDialogMode;
    req: SessionRequest;
  } | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("session_requests")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      toast.error(
        tr("تعذر تحميل الطلبات: ", "Error loading requests: ") + error.message,
      );
      setLoading(false);
      return;
    }
    if (data && data.length > 0) {
      const allIds = [
        ...new Set(
          data.flatMap((r) =>
            [r.student_id, r.teacher_id].filter((x): x is string => Boolean(x)),
          ),
        ),
      ];
      const { data: profiles } = await supabase.rpc("get_public_profiles", {
        _user_ids: allIds,
      });
      const pMap = new Map(
        (profiles || []).map((p) => [p.user_id, p.full_name]),
      );
      setRequests(
        data.map((r) => ({
          ...r,
          student_name: pMap.get(r.student_id) || "—",
          teacher_name: r.teacher_id
            ? pMap.get(r.teacher_id) || "—"
            : undefined,
        })),
      );
    } else {
      setRequests([]);
    }
    setLoading(false);
  }, [tr]);

  const fetchTeachers = useCallback(async () => {
    const { data: tps } = await supabase
      .from("teacher_profiles")
      .select("user_id");
    if (tps && tps.length > 0) {
      const ids = tps.map((t) => t.user_id);
      const { data: profiles } = await supabase.rpc("get_public_profiles", {
        _user_ids: ids,
      });
      setTeachers(
        (profiles || []).map((p) => ({
          user_id: p.user_id,
          full_name: p.full_name,
        })),
      );
    }
  }, []);

  useEffect(() => {
    fetchRequests();
    fetchTeachers();
  }, [fetchRequests, fetchTeachers]);

  // Realtime: refresh on any change to session_requests
  useEffect(() => {
    const channel = supabase
      .channel(`admin-session-requests-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "session_requests" },
        () => {
          fetchRequests();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchRequests]);

  const handleAssign = async () => {
    if (!assigningId || !assignTeacherId) return;
    setAssigning(true);
    try {
      const { error } = await supabase
        .from("session_requests")
        .update({
          teacher_id: assignTeacherId,
          zoom_url: assignZoom || null,
          status: "assigned",
        })
        .eq("id", assigningId);
      if (error) throw error;
      // Assigning a tutor to a paid booking is the admin's approval: confirm it
      // now with a Zoom meeting scheduled at the session time, or with the link
      // the admin entered. The WhatsApp reminder goes out an hour before.
      const req = requests.find((r) => r.id === assigningId);
      if (req?.payment_state === "paid" && !assignZoom) {
        await handleStatusChange(assigningId, "confirmed");
      } else if (req?.payment_state === "paid") {
        await supabase
          .from("session_requests")
          .update({ status: "confirmed" })
          .eq("id", assigningId);
        toast.success(
          tr(
            "تم التأكيد برابط Zoom اللي كتبته. التذكير هيتبعت قبلها بساعة.",
            "Confirmed with the Zoom link you entered. The reminder goes out an hour before.",
          ),
        );
      } else {
        toast.success(t("sales_assigned"));
      }
      setAssigningId(null);
      setAssignTeacherId("");
      setAssignZoom("");
      fetchRequests();
    } catch (caught) {
      const err = caught as Error;
      toast.error("Error: " + err.message);
    }
    setAssigning(false);
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    setUpdatingId(id);
    try {
      if (newStatus === "confirmed") {
        const { data, error } = await supabase.functions.invoke(
          "confirm-session-request",
          {
            body: { request_id: id },
          },
        );
        if (error) throw error;
        if (!data?.success)
          throw new Error(
            data?.error ||
              tr("تعذر تأكيد الحجز", "Couldn't confirm the booking"),
          );
        toast.success(
          tr(
            "تم التأكيد واتعمل رابط Zoom مجدول على ميعاد الحصة، وظاهر للطالب في حجوزاته. تذكير الواتساب بالرابط هيتبعت قبلها بساعة.",
            "Confirmed: a Zoom meeting was scheduled for the session time and shows in the student's bookings. The WhatsApp reminder with the link goes out an hour before.",
          ),
          { duration: 8000 },
        );
      } else {
        const { error } = await supabase
          .from("session_requests")
          .update({ status: newStatus })
          .eq("id", id);
        if (error) throw error;
        toast.success(tr("تم التحديث", "Updated"));
      }
      fetchRequests();
    } catch (caught) {
      const err = caught as Error;
      toast.error("Error: " + err.message);
    }
    setUpdatingId(null);
  };

  const statusColor: Record<string, string> = {
    pending: "bg-warning/10 text-warning",
    pending_payment: "bg-warning/10 text-warning",
    paid_awaiting_assignment:
      "bg-orange-500/15 text-orange-600 dark:text-orange-400",
    assigned: "bg-primary/10 text-primary",
    confirmed: "bg-success/10 text-success",
    rejected: "bg-destructive/10 text-destructive",
    cancelled: "bg-muted text-muted-foreground",
    completed: "bg-success/10 text-success",
  };

  const statusLabel: Record<string, string> = {
    pending: tr("قيد الانتظار", "Pending"),
    pending_payment: tr("بانتظار الدفع", "Awaiting payment"),
    paid_awaiting_assignment: tr(
      "💰 مدفوع — بانتظار موافقتك",
      "💰 Paid — awaiting your approval",
    ),
    assigned: tr("تم التعيين", "Assigned"),
    confirmed: tr("مؤكد", "Confirmed"),
    rejected: tr("مرفوض", "Rejected"),
    cancelled: tr("ملغي", "Cancelled"),
    completed: tr("مكتمل", "Completed"),
  };

  const refundLabel: Record<string, string> = {
    cancellation_requested: tr("طلب إلغاء مفتوح", "Cancellation requested"),
    refund_not_required: tr("لا يتطلب استرداد", "No refund needed"),
    refund_pending: tr("استرداد قيد المراجعة", "Refund under review"),
    refund_approved: tr(
      "استرداد موافق عليه — بانتظار التنفيذ",
      "Refund approved — awaiting payout",
    ),
    refunded: tr("تم الاسترداد (مرجع مسجّل)", "Refunded (reference recorded)"),
    refund_rejected: tr("استرداد مرفوض", "Refund rejected"),
    credit_issued: tr("رصيد في الحساب", "Account credit"),
  };

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== "all") {
        const group = FILTER_GROUPS[statusFilter];
        if (group ? !group.includes(r.status) : r.status !== statusFilter)
          return false;
      }
      if (searchQ) {
        const q = searchQ.toLowerCase();
        return (
          r.student_name?.toLowerCase().includes(q) ||
          r.teacher_name?.toLowerCase().includes(q) ||
          r.subject?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [requests, statusFilter, searchQ]);

  const stats = {
    needsAction: requests.filter((r) =>
      FILTER_GROUPS.needs_action.includes(r.status),
    ).length,
    awaitingPayment: requests.filter((r) => r.status === "pending_payment")
      .length,
    upcoming: requests.filter((r) => FILTER_GROUPS.upcoming.includes(r.status))
      .length,
    completed: requests.filter((r) => r.status === "completed").length,
  };

  const showRequests = (filter: string) => {
    setSubTab("requests");
    setStatusFilter((f) => (f === filter ? "all" : filter));
  };

  /** Every action a row allows; the first `primary` one becomes the row's main button. */
  const rowActions = (r: SessionRequest): RowAction[] => {
    const busy = updatingId === r.id;
    const zoomBusy = zoomCreatingId === r.id;
    const open = !["cancelled", "completed", "rejected"].includes(r.status);
    const unassigned = [
      "pending",
      "pending_payment",
      "paid_awaiting_assignment",
    ];
    const actions: RowAction[] = [];
    if (r.status === "paid_awaiting_assignment" && r.teacher_id)
      actions.push({
        key: "approve",
        label: tr("موافقة وتأكيد", "Approve & confirm"),
        icon: CheckCircle,
        tone: "success",
        primary: true,
        busy,
        title: tr(
          "يعمل رابط Zoom مجدول، وتذكير الواتساب بالرابط قبلها بساعة",
          "Schedules the Zoom meeting; the WhatsApp reminder with the link goes an hour before",
        ),
        onClick: () => handleStatusChange(r.id, "confirmed"),
      });
    if (r.status === "assigned")
      actions.push({
        key: "confirm",
        label: tr("تأكيد", "Confirm"),
        icon: CheckCircle,
        tone: "success",
        primary: true,
        busy,
        onClick: () => handleStatusChange(r.id, "confirmed"),
      });
    if (unassigned.includes(r.status))
      actions.push({
        key: "assign",
        label: r.teacher_id
          ? tr("تغيير المدرس", "Change tutor")
          : t("sales_assign"),
        icon: Users,
        primary: !r.teacher_id,
        onClick: () => {
          setAssigningId(r.id);
          setAssignTeacherId(r.teacher_id || "");
          setAssignZoom(r.zoom_url || "");
        },
      });
    if (r.status === "assigned" || r.status === "confirmed")
      actions.push({
        key: "complete",
        label: tr("إنهاء الحصة", "Mark completed"),
        icon: CheckCircle,
        tone: "success",
        primary: r.status === "confirmed",
        busy,
        onClick: () => handleStatusChange(r.id, "completed"),
      });
    if (r.zoom_url)
      actions.push({
        key: "zoom",
        label: tr("فتح رابط Zoom", "Open Zoom link"),
        icon: Video,
        href: r.zoom_url,
      });
    if (r.status === "pending_payment" && r.payment_state === "unpaid")
      actions.push({
        key: "pay",
        label: tr("رابط دفع للطالب", "Payment link for student"),
        icon: Link2,
        busy: linkCreatingId === r.id,
        onClick: () => void handlePaymentLink(r),
      });
    if (r.status === "pending" || r.status === "pending_payment")
      actions.push({
        key: "instant",
        label: tr("اجتماع Zoom فوري", "Instant Zoom meeting"),
        icon: Video,
        busy: zoomBusy,
        onClick: () => handleInstantZoom(r.id),
      });
    if (
      (r.status === "assigned" || r.status === "confirmed") &&
      sessionEnded(r)
    )
      actions.push({
        key: "again",
        label: tr("جلسة أخرى (الميعاد عدّى)", "Another session (time passed)"),
        icon: Video,
        busy: zoomBusy,
        onClick: () => handleInstantZoom(r.id),
      });
    if (
      r.payment_state !== "unpaid" &&
      r.refund_status &&
      r.refund_status !== "refunded"
    )
      actions.push({
        key: "refund",
        label: tr("قرار الاسترداد", "Refund decision"),
        icon: CreditCard,
        onClick: () => setDialog({ mode: "decision", req: r }),
      });
    if (r.refund_status === "refund_approved")
      actions.push({
        key: "record",
        label: tr("تسجيل الاسترداد المنفّذ", "Record completed refund"),
        icon: CreditCard,
        onClick: () => setDialog({ mode: "record", req: r }),
      });
    if (open)
      actions.push({
        key: "cancel",
        label: tr("إلغاء الحجز", "Cancel booking"),
        icon: XCircle,
        tone: "danger",
        busy,
        onClick: () => setDialog({ mode: "cancel", req: r }),
      });
    return actions;
  };

  const toneClass = (tone: RowAction["tone"]) =>
    tone === "success"
      ? "text-success"
      : tone === "danger"
        ? "text-destructive"
        : "text-foreground";

  const statCards: {
    key: string;
    label: string;
    value: number;
    icon: LucideIcon;
    color: string;
    hint?: string;
  }[] = [
    {
      key: "needs_action",
      label: tr("تحتاج إجراء منك", "Needs your action"),
      value: stats.needsAction,
      icon: AlertCircle,
      color: "bg-warning/15 text-warning",
      hint: tr("تعيين مدرس أو موافقة", "Assign a tutor or approve"),
    },
    {
      key: "pending_payment",
      label: tr("بانتظار الدفع", "Awaiting payment"),
      value: stats.awaitingPayment,
      icon: Clock,
      color: "bg-primary/10 text-primary",
    },
    {
      key: "upcoming",
      label: tr("مؤكدة وقادمة", "Assigned & confirmed"),
      value: stats.upcoming,
      icon: UserCheck,
      color: "bg-accent/40 text-accent-foreground",
    },
    {
      key: "completed",
      label: tr("مكتملة", "Completed"),
      value: stats.completed,
      icon: CheckCircle,
      color: "bg-success/10 text-success",
    },
  ];

  const subTabs: {
    key: SubTab;
    label: string;
    icon: LucideIcon;
    badge?: number;
  }[] = [
    {
      key: "requests",
      label: tr("طلبات الحجز", "Booking requests"),
      icon: ShoppingBag,
      badge: stats.needsAction || undefined,
    },
    { key: "links", label: tr("روابط الدفع", "Payment links"), icon: Link2 },
    { key: "zoom", label: tr("جلسات Zoom", "Zoom sessions"), icon: Video },
    {
      key: "credits",
      label: tr("أرصدة الحصص", "Session credits"),
      icon: Wallet,
    },
    {
      key: "direct",
      label: tr("حجوزات المعلمين المباشرة", "Direct tutor bookings"),
      icon: CalendarDays,
    },
  ];

  const menuRow = openMenu
    ? filteredRequests.find((r) => r.id === openMenu.id)
    : undefined;
  const menuActions = (() => {
    if (!menuRow) return [];
    const all = rowActions(menuRow);
    const primary = all.find((a) => a.primary);
    return all.filter((a) => a !== primary);
  })();

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Request stats: each card filters the requests list */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((s) => {
          const active = subTab === "requests" && statusFilter === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => showRequests(s.key)}
              aria-pressed={active}
              className={`card-base p-4 text-start transition-colors hover:border-primary/40 ${active ? "ring-2 ring-primary border-primary/40" : ""}`}
            >
              <div className="flex items-center gap-3">
                <span className={`icon-box !w-10 !h-10 ${s.color}`}>
                  <s.icon size={18} />
                </span>
                <div className="min-w-0">
                  <div className="text-xl font-black leading-tight">
                    {s.value}
                  </div>
                  <div className="text-muted-foreground text-xs truncate">
                    {s.label}
                  </div>
                </div>
              </div>
              {s.hint && s.value > 0 && (
                <div className="mt-2 text-[11px] font-bold text-warning">
                  {s.hint}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Sub-sections */}
      <div
        role="tablist"
        className="flex gap-1 overflow-x-auto border-b border-border -mx-1 px-1"
      >
        {subTabs.map((tab) => {
          const active = subTab === tab.key;
          return (
            <button
              key={tab.key}
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.key)}
              className={`shrink-0 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold border-b-2 -mb-px transition-colors ${active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              <tab.icon size={15} />
              {tab.label}
              {tab.badge ? (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-warning text-white text-[11px] font-black inline-flex items-center justify-center">
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {subTab === "links" && (
        <AdminPaymentLinks refreshKey={linksRefresh} teachers={teachers} />
      )}
      {subTab === "zoom" && <AdminZoomSessions />}
      {subTab === "credits" && (
        <AdminSessionCredits
          refreshKey={linksRefresh}
          teachers={teachers}
          onBooked={() => void fetchRequests()}
        />
      )}
      {subTab === "direct" && (
        <div className="card-base p-6">
          <BookingManager role="admin" />
        </div>
      )}

      {subTab === "requests" && (
        <div className="card-base p-4 sm:p-6 space-y-4">
          {/* Filters & Search */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={16}
                className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder={tr(
                  "ابحث باسم الطالب، المعلم، أو المادة...",
                  "Search by student, tutor or subject...",
                )}
                className="input-base !ps-10 !py-2.5 text-sm"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-base !py-2.5 text-sm !w-auto min-w-[160px]"
            >
              <option value="all">{tr("كل الحالات", "All statuses")}</option>
              <option value="needs_action">
                {tr("تحتاج إجراء منك", "Needs your action")}
              </option>
              <option value="upcoming">
                {tr("مؤكدة وقادمة", "Assigned & confirmed")}
              </option>
              <option value="pending">{tr("قيد الانتظار", "Pending")}</option>
              <option value="pending_payment">
                {tr("بانتظار الدفع", "Awaiting payment")}
              </option>
              <option value="paid_awaiting_assignment">
                {tr("مدفوع — بانتظار موافقتك", "Paid — awaiting your approval")}
              </option>
              <option value="assigned">{tr("تم التعيين", "Assigned")}</option>
              <option value="confirmed">{tr("مؤكد", "Confirmed")}</option>
              <option value="completed">{tr("مكتمل", "Completed")}</option>
              <option value="rejected">{tr("مرفوض", "Rejected")}</option>
              <option value="cancelled">{tr("ملغي", "Cancelled")}</option>
            </select>
            <button
              onClick={fetchRequests}
              className="btn-outline !py-2.5 !px-3 text-sm flex items-center gap-2"
              title={tr("تحديث", "Refresh")}
            >
              <RefreshCw size={14} />
              <span className="hidden sm:inline">{tr("تحديث", "Refresh")}</span>
            </button>
            <span className="text-xs text-muted-foreground ms-auto">
              {filteredRequests.length} / {requests.length}
            </span>
          </div>

          {/* Requests table */}
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="animate-spin text-primary" size={24} />
            </div>
          ) : filteredRequests.length === 0 ? (
            <p className="text-muted-foreground text-sm text-center py-8">
              {t("sales_no_requests")}
            </p>
          ) : (
            <div className="overflow-x-auto -mx-4 sm:mx-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground text-xs">
                    <th className="text-start py-3 px-3">{t("th_student")}</th>
                    <th className="text-start py-3 px-3">
                      {tr("الموعد", "When")}
                    </th>
                    <th className="text-start py-3 px-3">{t("th_teacher")}</th>
                    <th className="text-start py-3 px-3">{t("th_status")}</th>
                    <th className="text-end py-3 px-3">{t("th_actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map((r) => {
                    const actions = rowActions(r);
                    const primary = actions.find((a) => a.primary);
                    const more = actions.filter((a) => a !== primary);
                    return (
                      <tr
                        key={r.id}
                        className="border-b last:border-0 hover:bg-secondary/40 align-top"
                      >
                        <td className="py-3 px-3">
                          <div className="font-bold">{r.student_name}</div>
                          <div className="text-xs text-muted-foreground">
                            {r.subject || "—"}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap" dir="ltr">
                          <div className="text-start">
                            {r.preferred_date || "—"}
                          </div>
                          <div className="text-xs text-muted-foreground text-start">
                            {r.preferred_time?.slice(0, 5)}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {r.teacher_name || (
                            <span className="text-muted-foreground">
                              {tr("لم يُعيَّن", "Not assigned")}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-block px-2 py-1 rounded-full text-xs font-bold whitespace-nowrap ${statusColor[r.status] || "bg-muted text-muted-foreground"}`}
                          >
                            {statusLabel[r.status] || r.status}
                          </span>
                          {r.refund_status && (
                            <span className="block mt-1 text-[11px] font-bold text-primary">
                              {refundLabel[r.refund_status] || r.refund_status}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-end gap-2">
                            {primary && (
                              <button
                                disabled={primary.busy}
                                onClick={primary.onClick}
                                title={primary.title}
                                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${primary.tone === "success" ? "bg-success text-success-foreground" : "bg-primary text-primary-foreground"}`}
                              >
                                {primary.busy ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : (
                                  <primary.icon size={12} />
                                )}
                                {primary.label}
                              </button>
                            )}
                            {more.length > 0 && (
                              <button
                                onClick={(e) => {
                                  const rect =
                                    e.currentTarget.getBoundingClientRect();
                                  setOpenMenu((m) =>
                                    m?.id === r.id ? null : { id: r.id, rect },
                                  );
                                }}
                                aria-haspopup="menu"
                                aria-expanded={openMenu?.id === r.id}
                                aria-label={tr("إجراءات أخرى", "More actions")}
                                className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary"
                              >
                                <MoreHorizontal size={16} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Row "more" menu (fixed, so the scrolling table never clips it) */}
      {openMenu && menuRow && (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-50 w-60 rounded-xl border bg-card shadow-2xl p-1.5 animate-nav-drop"
          style={{
            top: Math.min(openMenu.rect.bottom + 6, window.innerHeight - 320),
            ...(document.documentElement.dir === "rtl"
              ? { left: Math.max(8, openMenu.rect.left) }
              : {
                  right: Math.max(8, window.innerWidth - openMenu.rect.right),
                }),
          }}
        >
          {menuActions.map((a) =>
            a.href ? (
              <a
                key={a.key}
                href={a.href}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                onClick={() => setOpenMenu(null)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-secondary"
              >
                <a.icon size={15} className="text-muted-foreground" />
                {a.label}
              </a>
            ) : (
              <button
                key={a.key}
                role="menuitem"
                disabled={a.busy}
                title={a.title}
                onClick={() => {
                  setOpenMenu(null);
                  a.onClick?.();
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-start hover:bg-secondary disabled:opacity-50 ${toneClass(a.tone)}`}
              >
                {a.busy ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <a.icon size={15} />
                )}
                {a.label}
              </button>
            ),
          )}
        </div>
      )}

      {dialog && (
        <SessionCancelRefundDialog
          mode={dialog.mode}
          request={dialog.req}
          onClose={() => setDialog(null)}
          onDone={fetchRequests}
        />
      )}

      {/* Instant meeting links modal */}
      {instantMeeting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="instant-meeting-title"
          onClick={() => setInstantMeeting(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-card p-6 text-card-foreground shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <h3 id="instant-meeting-title" className="text-xl font-black">
                {tr("تم إنشاء الاجتماع", "Meeting created")}
              </h3>
              <button
                type="button"
                onClick={() => setInstantMeeting(null)}
                className="rounded-lg px-3 py-1.5 text-sm font-bold text-muted-foreground hover:bg-muted"
                aria-label={tr(
                  "إغلاق نافذة روابط الاجتماع",
                  "Close the meeting links window",
                )}
              >
                {tr("إغلاق", "Close")}
              </button>
            </div>

            {instantMeeting.hostLink ? (
              <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-gray-900">
                <p className="mb-2 flex items-center gap-2 font-bold">
                  <Crown size={17} className="text-amber-600" />{" "}
                  {tr("رابط الهوست", "Host link")}
                </p>
                <input
                  readOnly
                  value={instantMeeting.hostLink}
                  onFocus={(event) => event.currentTarget.select()}
                  className="mb-3 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-left"
                  dir="ltr"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyMeetingLink(
                        tr("الهوست", "host"),
                        instantMeeting.hostLink!,
                      )
                    }
                    className="btn-outline flex flex-1 items-center justify-center gap-2"
                  >
                    <Copy size={15} /> {tr("نسخ", "Copy")}
                  </button>
                  <a
                    href={instantMeeting.hostLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary flex flex-1 items-center justify-center gap-2"
                  >
                    <ExternalLink size={15} />{" "}
                    {tr("افتح كهوست", "Open as host")}
                  </a>
                </div>
              </div>
            ) : (
              <p className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                {tr(
                  "لم تُرجع Zoom رابط الهوست. استخدم رابط الضيف أو أنشئ اجتماعاً جديداً.",
                  "Zoom didn't return a host link. Use the guest link or create a new meeting.",
                )}
              </p>
            )}

            <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-gray-900">
              <p className="mb-2 flex items-center gap-2 font-bold">
                <Users size={17} className="text-emerald-600" />{" "}
                {tr("رابط الطالب", "Student link")}
              </p>
              <input
                readOnly
                value={instantMeeting.guestLink}
                onFocus={(event) => event.currentTarget.select()}
                className="mb-3 w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-xs text-left"
                dir="ltr"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyMeetingLink(
                      tr("الطالب", "student"),
                      instantMeeting.guestLink,
                    )
                  }
                  className="btn-outline flex flex-1 items-center justify-center gap-2"
                >
                  <Copy size={15} /> {tr("نسخ", "Copy")}
                </button>
                <a
                  href={instantMeeting.guestLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary flex flex-1 items-center justify-center gap-2"
                >
                  <ExternalLink size={15} />{" "}
                  {tr("افتح كطالب", "Open as student")}
                </a>
              </div>
            </div>

            {(instantMeeting.meetingId || instantMeeting.passcode) && (
              <p
                className="rounded-lg bg-muted px-3 py-2 text-center font-mono text-xs"
                dir="ltr"
              >
                {instantMeeting.meetingId &&
                  `Meeting ID: ${instantMeeting.meetingId}`}
                {instantMeeting.meetingId && instantMeeting.passcode && " | "}
                {instantMeeting.passcode &&
                  `Passcode: ${instantMeeting.passcode}`}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Assignment modal */}
      {assigningId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-card rounded-2xl shadow-xl w-full max-w-md mx-4 p-6"
          >
            <h3 className="font-extrabold text-lg mb-4">
              {t("sales_assign_teacher")}
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {t("sales_select_teacher")}
                </label>
                <select
                  value={assignTeacherId}
                  onChange={(e) => setAssignTeacherId(e.target.value)}
                  className="input-base"
                >
                  <option value="">—</option>
                  {teachers.map((tc) => (
                    <option key={tc.user_id} value={tc.user_id}>
                      {tc.full_name || tc.user_id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  {t("sales_zoom_url")}
                </label>
                <input
                  value={assignZoom}
                  onChange={(e) => setAssignZoom(e.target.value)}
                  placeholder={tr(
                    "سيبه فاضي ويتعمل رابط Zoom مجدول تلقائي",
                    "Leave empty to schedule a Zoom link automatically",
                  )}
                  className="input-base"
                />
              </div>
              <div className="flex gap-3">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  onClick={handleAssign}
                  disabled={!assignTeacherId || assigning}
                  className="btn-primary flex-1 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {assigning && <Loader2 size={16} className="animate-spin" />}
                  {t("sales_confirm_assign")}
                </motion.button>
                <button
                  onClick={() => setAssigningId(null)}
                  className="btn-outline flex-1"
                >
                  {t("action_cancel")}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default SalesHub;
