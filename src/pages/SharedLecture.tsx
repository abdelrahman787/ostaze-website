import { FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "@/lib/router-compat";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Loader2,
  Maximize,
  MessageCircle,
  PlayCircle,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import NoIndex from "@/components/NoIndex";
import { supabase } from "@/integrations/supabase/client";
import { functionErrorMessage } from "@/lib/functionError";
import { toEmbedUrl } from "@/lib/lectureEmbed";
import { waLink } from "@/lib/whatsapp";

type Lecture = { title: string; description: string | null; video_url: string };
type State = "checking" | "form" | "open" | "missing";

type LockableOrientation = ScreenOrientation & {
  lock?: (o: "landscape") => Promise<void>;
};

/** Full screen for the player box, turned sideways on phones that allow it. */
async function enterFullscreen(el: HTMLElement | null) {
  if (!el) return;
  try {
    if (el.requestFullscreen) await el.requestFullscreen();
    else
      (
        el as HTMLElement & { webkitRequestFullscreen?: () => void }
      ).webkitRequestFullscreen?.();
    await (screen.orientation as LockableOrientation | undefined)
      ?.lock?.("landscape")
      .catch(() => undefined);
  } catch {
    // Not allowed here (e.g. iPhone Safari): the player's own button still works.
  }
}

const DEVICE_KEY = "ostaze_device_token";

/** Random per-browser token; the server only keeps its hash. */
function deviceToken(): string {
  try {
    const kept = localStorage.getItem(DEVICE_KEY);
    if (kept && /^[A-Za-z0-9_-]{32,64}$/.test(kept)) return kept;
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const made = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    localStorage.setItem(DEVICE_KEY, made);
    return made;
  } catch {
    // No storage (private mode): a fresh token each visit, so the form shows again.
    return "anon" + crypto.randomUUID().replace(/-/g, "");
  }
}

async function call(body: Record<string, string>) {
  const { data, error } = await supabase.functions.invoke("lecture-access", {
    body,
  });
  if (error) throw new Error(await functionErrorMessage(error));
  return data as Lecture & { title: string };
}

// Recorded lecture shared by link + code: visitors must leave name, phone and
// email (a lead) before the video shows. No way to dismiss the form.
const SharedLecture = ({ slug }: { slug: string }) => {
  const { tr } = useLanguage();
  const [state, setState] = useState<State>("checking");
  const [title, setTitle] = useState("");
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    code: "",
  });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const playerRef = useRef<HTMLDivElement>(null);
  const [canFullscreen, setCanFullscreen] = useState(false);

  useEffect(() => {
    const d = document as Document & { webkitFullscreenEnabled?: boolean };
    setCanFullscreen(Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled));
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const info = await call({ action: "info", slug });
        if (!active) return;
        setTitle(info.title);
      } catch {
        if (active) setState("missing");
        return;
      }
      try {
        const again = await call({
          action: "resume",
          slug,
          device: deviceToken(),
        });
        if (!active) return;
        setLecture(again);
        setState("open");
      } catch {
        if (active) setState("form");
      }
    })();
    return () => {
      active = false;
    };
  }, [slug]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError("");
    setSending(true);
    try {
      const opened = await call({
        action: "open",
        slug,
        device: deviceToken(),
        ...form,
      });
      setLecture(opened);
      setState("open");
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(
        code === "wrong_code"
          ? tr(
              "الكود غلط. اتأكد منه وجرّب تاني.",
              "Wrong code. Check it and try again.",
            )
          : code === "taken"
            ? tr(
                "الرابط ده اتفتح قبل كده من جهاز تاني. لو ده رابطك، كلّم فريق أستاذي.",
                "This link was already opened on another device. If it's yours, contact the OSTAZE team.",
              )
            : code === "invalid"
              ? tr(
                  "راجع البيانات: الاسم، ورقم موبايل صحيح، وإيميل صحيح، والكود 6 أرقام.",
                  "Check your details: name, a valid phone, a valid email and the 6-digit code.",
                )
              : code === "rate_limited"
                ? tr(
                    "محاولات كتير. استنى 10 دقايق وجرّب تاني.",
                    "Too many attempts. Wait 10 minutes and try again.",
                  )
                : code === "not_found"
                  ? tr("الرابط ده اتقفل.", "This link is no longer active.")
                  : tr(
                      "حصل خطأ، جرّب تاني.",
                      "Something went wrong. Try again.",
                    ),
      );
    } finally {
      setSending(false);
    }
  };

  const set = (k: keyof typeof form) => (v: string) =>
    setForm((f) => ({ ...f, [k]: v }));

  if (state === "missing")
    return (
      <main className="min-h-[70vh] flex items-center justify-center p-4 pt-page">
        <NoIndex title={tr("محاضرة", "Lecture")} />
        <section className="card-base p-8 max-w-md w-full text-center">
          <AlertCircle className="mx-auto mb-3 text-destructive" size={32} />
          <h1 className="text-xl font-extrabold mb-2">
            {tr(
              "الرابط ده مش موجود أو اتقفل",
              "This link doesn't exist or was turned off",
            )}
          </h1>
          <p className="text-sm text-muted-foreground mb-5">
            {tr(
              "اطلب رابط جديد من فريق أستاذي.",
              "Ask the OSTAZE team for a new link.",
            )}
          </p>
          <a
            href={waLink()}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary inline-flex items-center gap-2"
          >
            <MessageCircle size={16} /> {tr("كلّمنا واتساب", "WhatsApp us")}
          </a>
        </section>
      </main>
    );

  const embed = lecture ? toEmbedUrl(lecture.video_url) : null;

  return (
    <main className="max-w-4xl mx-auto px-4 pt-page pb-16">
      <NoIndex title={title || tr("محاضرة", "Lecture")} />

      {state === "open" && lecture ? (
        <>
          <span className="inline-flex items-center gap-1 rounded-full bg-success/15 text-success text-xs font-bold px-3 py-1">
            <CheckCircle2 size={14} /> {tr("تم الدخول", "Unlocked")}
          </span>
          <h1 className="text-2xl md:text-3xl font-extrabold mt-3 mb-2">
            {lecture.title}
          </h1>
          {lecture.description && (
            <p className="text-muted-foreground mb-5 whitespace-pre-line">
              {lecture.description}
            </p>
          )}
          {embed && (
            <div
              ref={playerRef}
              className={`relative w-full rounded-2xl overflow-hidden bg-ink shadow-lg ${
                embed.startsWith("https://drive.google.com/")
                  ? "aspect-[4/3] sm:aspect-video"
                  : "aspect-video"
              }`}
            >
              <iframe
                src={embed}
                title={lecture.title}
                className="absolute inset-0 w-full h-full"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
          {embed && canFullscreen && (
            <button
              type="button"
              onClick={() => void enterFullscreen(playerRef.current)}
              className="btn-primary w-full sm:w-auto mt-3 inline-flex items-center justify-center gap-2"
            >
              <Maximize size={16} /> {tr("ملء الشاشة", "Full screen")}
            </button>
          )}
          {embed && (
            <p className="text-sm text-muted-foreground mt-2">
              {tr("الفيديو مش ظاهر؟", "Video not showing?")}{" "}
              <a
                href={lecture.video_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary font-bold hover:underline inline-flex items-center gap-1"
              >
                {tr("افتحه من هنا", "Open it here")} <ExternalLink size={12} />
              </a>
            </p>
          )}
          {!embed && (
            <a
              href={lecture.video_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary inline-flex items-center gap-2"
            >
              <PlayCircle size={18} /> {tr("افتح المحاضرة", "Open the lecture")}{" "}
              <ExternalLink size={14} />
            </a>
          )}
          <div className="card-base p-4 mt-5 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[220px]">
              <p className="font-bold">
                {tr(
                  "عايز حصة خاصة في المادة دي؟",
                  "Want a private session on this subject?",
                )}
              </p>
              <p className="text-sm text-muted-foreground">
                {tr(
                  "احجز مع دكتور جامعي أونلاين.",
                  "Book a live session with a university tutor.",
                )}
              </p>
            </div>
            <Link to="/teachers" className="btn-primary text-sm">
              {tr("احجز حصة", "Book a session")}
            </Link>
            <a
              href={waLink()}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost text-sm inline-flex items-center gap-2"
            >
              <MessageCircle size={16} /> {tr("كلّمنا واتساب", "WhatsApp us")}
            </a>
          </div>
        </>
      ) : (
        <>
          {/* Locked preview behind the mandatory form */}
          <div
            aria-hidden="true"
            className="blur-sm pointer-events-none select-none"
          >
            <h1 className="text-2xl md:text-3xl font-extrabold mb-4">
              {title || "…"}
            </h1>
            <div className="w-full aspect-video rounded-2xl bg-ink flex items-center justify-center">
              <PlayCircle size={64} className="text-white/40" />
            </div>
          </div>

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lead-title"
            className="fixed inset-0 z-[90] bg-foreground/55 overflow-y-auto"
          >
            <div className="min-h-full flex items-center justify-center p-4">
              {state === "checking" ? (
                <Loader2
                  className="animate-spin text-primary-foreground"
                  size={32}
                />
              ) : (
                <form
                  onSubmit={submit}
                  className="w-full max-w-md bg-card rounded-3xl p-6 shadow-2xl"
                >
                  <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
                    <GraduationCap size={28} />
                  </div>
                  <h2
                    id="lead-title"
                    className="text-xl font-extrabold text-center"
                  >
                    {tr(
                      "فضلًا املأ البيانات للدخول للمحاضرة",
                      "Please fill in your details to open the lecture",
                    )}
                  </h2>
                  {title && (
                    <p className="text-center text-primary font-bold mt-1">
                      {title}
                    </p>
                  )}
                  <p className="text-center text-xs text-muted-foreground mt-1 mb-4">
                    {tr(
                      "كل الخانات مطلوبة. الكود هتلاقيه مع رابط المحاضرة.",
                      "All fields are required. The code came with the lecture link.",
                    )}
                  </p>
                  {error && (
                    <div className="rounded-xl bg-destructive/10 text-destructive text-sm p-3 mb-3">
                      {error}
                    </div>
                  )}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-sm font-bold mb-1">
                        {tr("الاسم بالكامل", "Full name")}
                      </label>
                      <input
                        required
                        minLength={2}
                        maxLength={100}
                        autoComplete="name"
                        value={form.name}
                        onChange={(e) => set("name")(e.target.value)}
                        className="input-base"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold mb-1">
                        {tr("رقم الموبايل (واتساب)", "Mobile (WhatsApp)")}
                      </label>
                      <input
                        required
                        dir="ltr"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="01xxxxxxxxx"
                        value={form.phone}
                        onChange={(e) => set("phone")(e.target.value)}
                        className="input-base"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold mb-1">
                        {tr("الإيميل", "Email")}
                      </label>
                      <input
                        required
                        dir="ltr"
                        type="email"
                        autoComplete="email"
                        value={form.email}
                        onChange={(e) => set("email")(e.target.value)}
                        className="input-base"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold mb-1">
                        {tr("كود المحاضرة", "Lecture code")}
                      </label>
                      <input
                        required
                        dir="ltr"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        value={form.code}
                        onChange={(e) =>
                          set("code")(e.target.value.replace(/\D/g, ""))
                        }
                        className="input-base text-center text-xl font-bold tracking-[0.5em]"
                      />
                    </div>
                  </div>
                  <button
                    disabled={sending}
                    className="btn-primary w-full mt-5 flex items-center justify-center gap-2"
                  >
                    {sending && <Loader2 size={16} className="animate-spin" />}
                    {tr("دخول للمحاضرة", "Open the lecture")}
                  </button>
                  <p className="text-center text-xs text-muted-foreground mt-3">
                    {tr(
                      "بياناتك بتوصل لفريق أستاذي بس، علشان نتواصل معاك بخصوص المحاضرات.",
                      "Your details go only to the OSTAZE team, to contact you about lectures.",
                    )}
                  </p>
                </form>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
};

export default SharedLecture;
