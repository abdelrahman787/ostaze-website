import { FormEvent, useEffect, useState } from "react";
import { Link } from "@/lib/router-compat";
import { AlertCircle, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import NoIndex from "@/components/NoIndex";
import { supabase } from "@/integrations/supabase/client";

type Invite = { userId: string; token: string };
type State = "checking" | "valid" | "invalid" | "expired";

/** Reads #u=<user id>&t=<token> from the WhatsApp activation link. */
function readInvite(): Invite | null {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const userId = params.get("u");
  const token = params.get("t");
  return userId && token ? { userId, token } : null;
}

async function callInvite(body: Record<string, string>) {
  const { data, error } = await supabase.functions.invoke("tutor-invite", {
    body,
  });
  if (!error) return data as { valid?: boolean; name?: string; email?: string };
  const ctx = (error as { context?: Response }).context;
  const payload = ctx
    ? ((await ctx.json().catch(() => null)) as { error?: string } | null)
    : null;
  throw new Error(payload?.error ?? "server_error");
}

// Approved tutors land here from WhatsApp, choose a password and go straight
// into their dashboard (tutor-invite edge function).
const TutorWelcome = () => {
  const { tr } = useLanguage();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [state, setState] = useState<State>("checking");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const found = readInvite();
    if (!found) {
      setState("invalid");
      return;
    }
    setInvite(found);
    void callInvite({
      action: "check",
      user_id: found.userId,
      token: found.token,
    })
      .then((r) => {
        setName(r.name ?? "");
        setState("valid");
      })
      .catch((e: Error) =>
        setState(e.message === "expired" ? "expired" : "invalid"),
      );
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!invite || saving) return;
    if (password.length < 8)
      return toast.error(
        tr(
          "كلمة المرور لازم تكون ٨ حروف على الأقل",
          "Password must be at least 8 characters",
        ),
      );
    if (password !== confirmation)
      return toast.error(
        tr("كلمتا المرور مش متطابقتين", "Passwords do not match"),
      );
    setSaving(true);
    try {
      const { email } = await callInvite({
        action: "activate",
        user_id: invite.userId,
        token: invite.token,
        password,
      });
      window.history.replaceState({}, "", "/welcome");
      await supabase.auth.signOut({ scope: "local" });
      const { error } = await supabase.auth.signInWithPassword({
        email: email ?? "",
        password,
      });
      if (error) {
        toast.success(
          tr(
            "تم حفظ كلمة المرور. سجّل الدخول بإيميلك.",
            "Password saved. Sign in with your email.",
          ),
        );
        window.location.replace("/login");
        return;
      }
      window.location.replace("/dashboard");
    } catch (e) {
      setSaving(false);
      const code = e instanceof Error ? e.message : "";
      if (code === "invalid" || code === "expired") {
        setState(code);
        return;
      }
      toast.error(
        code === "weak_password"
          ? tr(
              "كلمة المرور ضعيفة، جرّب واحدة أطول فيها أرقام وحروف.",
              "That password is too weak. Try a longer one with letters and numbers.",
            )
          : code === "rate_limited"
            ? tr(
                "محاولات كتير، استنى شوية وجرّب تاني.",
                "Too many attempts. Wait a bit and try again.",
              )
            : tr("حصل خطأ، جرّب تاني.", "Something went wrong. Try again."),
      );
    }
  };

  const title = tr("تفعيل حساب المعلم", "Activate your tutor account");

  if (state !== "valid") {
    return (
      <main className="hero-gradient min-h-screen flex items-center justify-center p-4">
        <NoIndex title={title} />
        <section
          className="card-base p-8 w-full max-w-md text-center"
          aria-live="polite"
        >
          {state === "checking" ? (
            <>
              <Loader2
                className="mx-auto mb-4 animate-spin text-primary"
                size={32}
                aria-hidden="true"
              />
              <h1 className="text-2xl font-extrabold">
                {tr("جارٍ التحقق من الرابط", "Checking your link")}
              </h1>
            </>
          ) : (
            <>
              <AlertCircle
                className="mx-auto mb-4 text-destructive"
                size={32}
                aria-hidden="true"
              />
              <h1 className="text-2xl font-extrabold">
                {state === "expired"
                  ? tr("الرابط انتهت صلاحيته", "This link has expired")
                  : tr(
                      "الرابط غير صالح أو اتستخدم قبل كده",
                      "This link is invalid or was already used",
                    )}
              </h1>
              <p className="mt-2 mb-6 text-sm text-muted-foreground">
                {tr(
                  "لو فعّلت حسابك قبل كده سجّل دخولك عادي. غير كده كلّم فريق أستاذي يبعتلك رابط جديد.",
                  "If you already activated your account, just sign in. Otherwise ask the OSTAZE team for a new link.",
                )}
              </p>
              <Link to="/login" className="btn-primary inline-flex">
                {tr("تسجيل الدخول", "Sign in")}
              </Link>
            </>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="hero-gradient min-h-screen flex items-center justify-center p-4">
      <NoIndex title={title} />
      <form
        onSubmit={submit}
        className="card-base p-8 w-full max-w-md space-y-5"
      >
        <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
          <KeyRound size={26} />
        </div>
        <div className="text-center">
          <h1 className="text-2xl font-extrabold">
            {name
              ? tr(`أهلًا ${name}`, `Welcome, ${name}`)
              : tr("أهلًا بيك في أستاذي", "Welcome to OSTAZE")}
          </h1>
          <p className="text-sm text-muted-foreground mt-2">
            {tr(
              "اختار كلمة المرور اللي هتدخل بيها حسابك كمعلم.",
              "Choose the password you will use to sign in as a tutor.",
            )}
          </p>
        </div>
        <input
          className="input-base"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={tr("كلمة المرور الجديدة", "New password")}
          required
        />
        <input
          className="input-base"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          placeholder={tr("تأكيد كلمة المرور", "Confirm password")}
          required
        />
        <button
          className="btn-primary w-full flex items-center justify-center gap-2"
          disabled={saving}
        >
          {saving && <Loader2 size={16} className="animate-spin" />}
          {tr("حفظ والدخول لحسابي", "Save and open my account")}
        </button>
      </form>
    </main>
  );
};

export default TutorWelcome;
