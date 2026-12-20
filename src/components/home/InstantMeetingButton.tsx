import { useCallback, useEffect, useRef, useState } from "react";
import { Video, Loader2, Copy, Check, X, Crown, Users, Link2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { createInstantMeeting } from "@/lib/instantMeeting";

type MeetingResult = {
  meeting_id: number | null;
  host_link: string | null;
  guest_link: string;
  passcode: string | null;
  created_at: string;
};

// Keeps the last created meeting's links on this device so the admin can
// reopen them (e.g. to copy for the teacher/students) after closing the modal.
const STORAGE_KEY = "ostazze:last-instant-meeting";
const SAVED_MEETING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function readSavedMeeting(): MeetingResult | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MeetingResult;
    if (!parsed?.guest_link) return null;
    if (Date.now() - new Date(parsed.created_at).getTime() > SAVED_MEETING_MAX_AGE_MS) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveMeeting(m: MeetingResult) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(m));
  } catch {
    // Storage unavailable — links stay visible only while the modal is open.
  }
}

/**
 * "🚀 اعمل اجتماع فوري" button: calls the server to create a Zoom instant
 * meeting, then opens a modal showing the host link (start_url) and the guest
 * link (join_url) with copy buttons. Admin-only (enforced server-side).
 */
const InstantMeetingButton = () => {
  const { lang } = useLanguage();
  const ar = lang === "ar";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meeting, setMeeting] = useState<MeetingResult | null>(null);
  const [savedMeeting, setSavedMeeting] = useState<MeetingResult | null>(null);
  const [copied, setCopied] = useState<"host" | "guest" | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const closeModal = useCallback(() => setMeeting(null), []);

  // Restore the last created meeting's links (this device, last 24h).
  useEffect(() => {
    setSavedMeeting(readSavedMeeting());
  }, []);

  // Lock body scroll + close on Escape while the modal is open.
  useEffect(() => {
    if (!meeting) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [meeting, closeModal]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  const handleClick = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const result = await createInstantMeeting();
      if (result.success && result.guest_link) {
        const created: MeetingResult = {
          meeting_id: result.meeting_id ?? null,
          host_link: result.host_link ?? null,
          guest_link: result.guest_link,
          passcode: result.passcode ?? null,
          created_at: result.created_at ?? new Date().toISOString(),
        };
        setMeeting(created);
        saveMeeting(created);
        setSavedMeeting(created);
      } else {
        setError(
          result.error ||
            (ar ? "تعذر إنشاء الاجتماع." : "Could not create the meeting."),
        );
      }
    } catch {
      setError(
        ar
          ? "حدث خطأ أثناء إنشاء الاجتماع. تحقق من اتصالك وحاول مرة أخرى."
          : "Something went wrong while creating the meeting. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const copyLink = async (kind: "host" | "guest", url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(kind);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard unavailable — select the input text instead.
    }
  };

  const openLink = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <>
      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={handleClick}
          disabled={loading}
          className="btn-primary inline-flex items-center justify-center gap-2 text-sm sm:text-base disabled:opacity-60 disabled:cursor-not-allowed"
          aria-busy={loading}
        >
          {loading ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              {ar ? "جاري إنشاء الاجتماع..." : "Creating meeting..."}
            </>
          ) : error ? (
            <>{ar ? "🔄 حاول مرة تانية" : "🔄 Try again"}</>
          ) : (
            <>
              <Video size={18} />
              {ar ? "🚀 اعمل اجتماع فوري" : "🚀 Start an Instant Meeting"}
            </>
          )}
        </button>
        {savedMeeting && !meeting && (
          <button
            type="button"
            onClick={() => setMeeting(savedMeeting)}
            className="btn-outline inline-flex items-center justify-center gap-2 text-sm sm:text-base"
          >
            <Link2 size={16} />
            {ar ? "عرض الروابط" : "Show links"}
          </button>
        )}
        {error && (
          <div
            role="alert"
            className="max-w-md rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}
      </div>

      {meeting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 meeting-modal-overlay"
          style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)" }}
          onClick={closeModal}
          role="dialog"
          aria-modal="true"
          aria-label={ar ? "تم إنشاء الاجتماع" : "Meeting created"}
        >
          <div
            className="w-full max-w-[520px] max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 text-gray-900 meeting-modal-box"
            style={{ boxShadow: "0 25px 60px rgba(0,0,0,0.25)" }}
            onClick={(e) => e.stopPropagation()}
            dir={ar ? "rtl" : "ltr"}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <h3 className="text-xl font-black">
                {ar ? "🎉 تم إنشاء الاجتماع!" : "🎉 Meeting created!"}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label={ar ? "إغلاق" : "Close"}
                className="rounded-full p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800"
              >
                <X size={20} />
              </button>
            </div>

            {/* Host link */}
            {meeting.host_link && (
              <div
                className="mb-4 rounded-2xl border-2 p-4"
                style={{ borderColor: "#f59e0b", background: "#fffbeb" }}
              >
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-sm font-bold">
                    {ar ? "🔑 رابط الهوست" : "🔑 Host link"}
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-xs font-black text-white"
                    style={{ background: "#f59e0b" }}
                  >
                    HOST
                  </span>
                </div>
                <div className="mb-3 flex items-center gap-2">
                  <input
                    readOnly
                    value={meeting.host_link}
                    dir="ltr"
                    onFocus={(e) => e.target.select()}
                    className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-left text-gray-800 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => copyLink("host", meeting.host_link!)}
                    aria-label={ar ? "نسخ رابط الهوست" : "Copy host link"}
                    className="shrink-0 rounded-lg border border-amber-300 bg-white p-2 text-gray-700 transition-colors hover:bg-amber-100"
                  >
                    {copied === "host" ? <Check size={16} color="#10b981" /> : <Copy size={16} />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => openLink(meeting.host_link!)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90"
                  style={{ background: "#f59e0b" }}
                >
                  <Crown size={16} />
                  {ar ? "افتح كرابط هوست" : "Open as host"}
                </button>
              </div>
            )}

            {/* Guest link */}
            <div
              className="mb-4 rounded-2xl border-2 p-4"
              style={{ borderColor: "#10b981", background: "#f0fdf4" }}
            >
              <div className="mb-2 flex items-center gap-2">
                <span className="text-sm font-bold">
                  {ar ? "👥 رابط الضيوف" : "👥 Guest link"}
                </span>
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-black text-white"
                  style={{ background: "#10b981" }}
                >
                  GUEST
                </span>
              </div>
              <div className="mb-3 flex items-center gap-2">
                <input
                  readOnly
                  value={meeting.guest_link}
                  dir="ltr"
                  onFocus={(e) => e.target.select()}
                  className="min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-xs text-left text-gray-800 outline-none"
                />
                <button
                  type="button"
                  onClick={() => copyLink("guest", meeting.guest_link)}
                  aria-label={ar ? "نسخ رابط الضيوف" : "Copy guest link"}
                  className="shrink-0 rounded-lg border border-emerald-300 bg-white p-2 text-gray-700 transition-colors hover:bg-emerald-100"
                >
                  {copied === "guest" ? <Check size={16} color="#10b981" /> : <Copy size={16} />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => openLink(meeting.guest_link)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition-opacity hover:opacity-90"
                style={{ background: "#10b981" }}
              >
                <Users size={16} />
                {ar ? "افتح كرابط ضيف" : "Open as guest"}
              </button>
            </div>

            {/* Meeting meta */}
            <div className="mb-4 rounded-xl bg-gray-100 px-4 py-2.5 text-center font-mono text-xs text-gray-700" dir="ltr">
              {meeting.meeting_id && <span>Meeting ID: {meeting.meeting_id}</span>}
              {meeting.meeting_id && meeting.passcode && <span> | </span>}
              {meeting.passcode && <span>Pass: {meeting.passcode}</span>}
            </div>

            <p className="text-center text-xs leading-relaxed text-gray-500">
              {ar
                ? "💡 رابط الطالب للطلاب/الضيوف، ورابط الهوست ليك إنت لو هتفتح الاجتماع كـ Host."
                : "💡 The student link is for students/guests; the host link is for you if you'll open the meeting as host."}
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export default InstantMeetingButton;
