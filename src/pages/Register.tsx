import { getAuthCallbackUrl } from "@/lib/passwordRecovery";
import { useState, useMemo } from "react";
import { Link } from "@/lib/router-compat";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage, type TranslationKey } from "@/contexts/LanguageContext";
import {
  Eye,
  EyeOff,
  User,
  Mail,
  Lock,
  GraduationCap,
  Loader2,
  BookOpen,
  Users,
  Phone,
} from "lucide-react";
import { motion } from "framer-motion";
import PageHelmet from "@/components/PageHelmet";
import { supabase } from "@/integrations/supabase/client";

const getPasswordStrength = (
  pw: string,
): { level: number; label: string; color: string } => {
  if (pw.length < 6) return { level: 0, label: "", color: "" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1)
    return {
      level: 1,
      label: "register_password_weak",
      color: "bg-destructive",
    };
  if (score <= 2)
    return {
      level: 2,
      label: "register_password_medium",
      color: "bg-amber-500",
    };
  return {
    level: 3,
    label: "register_password_strong",
    color: "bg-emerald-500",
  };
};

const Register = () => {
  const { t, lang } = useLanguage();
  const { register } = useAuth();
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [agreedTerms, setAgreedTerms] = useState(false);
  // Defaults removed from UI; Egypt is the default market.
  const timezone = "Asia/Riyadh";
  const country = "EG";
  // Honeypot — bots fill this; real users never see it.
  const [website, setWebsite] = useState("");

  const pwStrength = useMemo(() => getPasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (website) {
      // Silent reject for bots
      setSuccess(true);
      return;
    }
    if (pwStrength.level < 2) {
      setError(
        lang === "ar"
          ? "كلمة المرور ضعيفة. استخدم 8+ أحرف مع أرقام وحروف كبيرة."
          : "Password too weak. Use 8+ chars with numbers and uppercase letters.",
      );
      return;
    }
    if (!agreedTerms) {
      setError(
        lang === "ar"
          ? "يجب الموافقة على الشروط والأحكام"
          : "You must agree to the terms and conditions",
      );
      return;
    }
    const phoneDigits = phone.replace(/[^0-9]/g, "");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      setError(
        lang === "ar"
          ? "أدخل رقم واتساب صحيح بصيغة دولية (مثال: 966501234567)"
          : "Enter a valid WhatsApp number in international format (e.g. 966501234567)",
      );
      return;
    }
    setLoading(true);
    setError("");
    const result = await register(
      email,
      password,
      fullName,
      "student",
      timezone,
    );
    if (result.error) {
      setError(result.error);
    } else {
      // Persist country + WhatsApp number on profile (best-effort)
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user?.id;
      if (uid) {
        await supabase
          .from("profiles")
          .update({ country, phone: phoneDigits })
          .eq("user_id", uid);
        // Fire the one-time welcome WhatsApp message
        supabase.functions.invoke("send-welcome-whatsapp", {
          body: { phone: phoneDigits, lang },
        });
      }
      setSuccess(true);
    }
    setLoading(false);
  };

  const handleGoogleSignup = async () => {
    setGoogleLoading(true);
    setError("");
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: getAuthCallbackUrl(window.location.origin) },
      });
      if (error) setError(error.message || t("login_error"));
    } catch (caught) {
      const err = caught as Error;
      setError(err.message || t("login_error"));
    }
    setGoogleLoading(false);
  };

  if (success) {
    return (
      <div className="hero-gradient min-h-screen flex items-center justify-center p-4">
        <PageHelmet title={t("register_success_title")} noindex />
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="card-base p-10 w-full max-w-md text-center"
        >
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-4">
            <Mail size={28} />
          </div>
          <h2 className="text-2xl font-extrabold mb-2">
            {t("register_success_title")}
          </h2>
          <p className="text-muted-foreground mb-6">
            {t("register_success_msg")}
          </p>
          <Link to="/login" className="btn-primary inline-block">
            {t("register_go_login")}
          </Link>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="hero-gradient min-h-screen flex items-center justify-center p-4 pt-page pb-10">
      <PageHelmet
        title={t("register_title")}
        description={t("register_subtitle")}
        noindex
      />
      <div className="w-full max-w-4xl flex flex-col lg:flex-row gap-0">
        {/* Left side - Illustration */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="hidden lg:flex lg:w-5/12 flex-col justify-center items-center p-10 rounded-s-2xl bg-gradient-to-br from-primary/10 to-primary/5 border border-border/50 border-e-0"
        >
          <div className="w-20 h-20 rounded-2xl stats-gradient text-primary-foreground flex items-center justify-center mb-6">
            <GraduationCap size={40} />
          </div>
          <h2 className="text-2xl font-extrabold mb-3 text-center">
            {lang === "ar"
              ? "ابدأ رحلتك التعليمية 🚀"
              : "Start Your Learning Journey 🚀"}
          </h2>
          <p className="text-muted-foreground text-center mb-8 max-w-xs">
            {t("register_subtitle")}
          </p>
          <div className="space-y-4 w-full max-w-xs">
            {[
              {
                icon: BookOpen,
                text:
                  lang === "ar"
                    ? "وصول فوري لأفضل المعلمين"
                    : "Instant access to the best teachers",
              },
              {
                icon: Users,
                text:
                  lang === "ar"
                    ? "معلمون موثّقون لكل مادة"
                    : "Verified tutors for every subject",
              },
            ].map((item, i) => (
              <div
                key={i}
                className="flex items-center gap-3 text-sm text-muted-foreground"
              >
                <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <item.icon size={16} />
                </div>
                <span>{item.text}</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Right side - Form */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="card-base p-10 w-full lg:w-7/12 lg:rounded-s-none"
        >
          <div className="text-center mb-6">
            <div className="w-16 h-16 rounded-2xl stats-gradient text-primary-foreground flex items-center justify-center mx-auto mb-4 lg:hidden">
              <GraduationCap size={28} />
            </div>
            <h1 className="text-2xl font-extrabold">{t("register_title")}</h1>
            <p className="text-muted-foreground text-sm mt-1">
              {t("register_subtitle")}
            </p>
          </div>

          {/* Google Sign-Up */}
          <button
            onClick={handleGoogleSignup}
            disabled={googleLoading}
            className="w-full flex items-center justify-center gap-3 bg-background border-2 border-input rounded-xl p-3 text-sm font-bold hover:bg-secondary/50 hover:shadow-md transition-all mb-4"
          >
            {googleLoading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <svg width="18" height="18" viewBox="0 0 48 48">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59a14.5 14.5 0 010-9.18l-7.98-6.19a24.003 24.003 0 000 21.56l7.98-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
            )}
            {t("register_google")}
          </button>

          <div className="flex items-center gap-3 mb-4">
            <div className="flex-1 h-px bg-border" />
            <span className="text-xs text-muted-foreground">
              {t("login_or")}
            </span>
            <div className="flex-1 h-px bg-border" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Honeypot field — hidden from real users, bots will fill it */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              aria-hidden="true"
              className="absolute opacity-0 pointer-events-none h-0 w-0 overflow-hidden"
            />
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {t("register_name")}
              </label>
              <div className="relative">
                <User
                  size={16}
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t("register_name")}
                  className="input-base !ps-10"
                  required
                  maxLength={100}
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {t("login_email")}
              </label>
              <div className="relative">
                <Mail
                  size={16}
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@example.com"
                  className="input-base !ps-10"
                  required
                  maxLength={255}
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {lang === "ar" ? "رقم الواتساب" : "WhatsApp number"}
              </label>
              <div className="relative">
                <Phone
                  size={16}
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+966 5X XXX XXXX"
                  className="input-base !ps-10"
                  required
                  maxLength={20}
                />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">
                {lang === "ar"
                  ? "سنرسل لك رسالة ترحيب وتأكيدات الحجز على واتساب."
                  : "We'll send your welcome message and booking confirmations on WhatsApp."}
              </p>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">
                {t("login_password")}
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("register_password_hint")}
                  className="input-base !ps-10 !pe-10"
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-label={showPass ? "Hide password" : "Show password"}
                >
                  {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {/* Password strength */}
              {password.length >= 6 && (
                <div className="mt-2 space-y-1">
                  <div className="flex gap-1">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${i <= pwStrength.level ? pwStrength.color : "bg-muted"}`}
                      />
                    ))}
                  </div>
                  <p
                    className={`text-xs font-medium ${pwStrength.level === 1 ? "text-destructive" : pwStrength.level === 2 ? "text-amber-500" : "text-emerald-500"}`}
                  >
                    {t(pwStrength.label as TranslationKey)}
                  </p>
                </div>
              )}

              {/* Password requirements checklist */}
              {password.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-[11px]">
                  {[
                    { ok: password.length >= 8, label: t("pwd_req_len") },
                    { ok: /[A-Z]/.test(password), label: t("pwd_req_upper") },
                    { ok: /[0-9]/.test(password), label: t("pwd_req_num") },
                    {
                      ok: /[^A-Za-z0-9]/.test(password),
                      label: t("pwd_req_sym"),
                    },
                  ].map((r, i) => (
                    <li
                      key={i}
                      className={`flex items-center gap-1.5 ${r.ok ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center text-[8px] font-bold"
                        style={{ borderColor: "currentColor" }}
                      >
                        {r.ok ? "✓" : ""}
                      </span>
                      {r.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Terms checkbox */}
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={agreedTerms}
                onChange={(e) => setAgreedTerms(e.target.checked)}
                className="mt-1 w-4 h-4 rounded border-border accent-primary"
              />
              <span className="text-sm text-muted-foreground">
                {t("register_terms_agree")}{" "}
                <Link
                  to="/terms"
                  className="text-primary font-semibold hover:underline"
                >
                  {t("footer_terms")}
                </Link>{" "}
                {t("register_and")}{" "}
                <Link
                  to="/privacy"
                  className="text-primary font-semibold hover:underline"
                >
                  {t("footer_privacy")}
                </Link>
              </span>
            </label>

            {error && (
              <div
                role="alert"
                aria-live="assertive"
                className="bg-destructive/10 border border-destructive/30 rounded-xl p-3 text-destructive text-sm"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !agreedTerms}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {loading && (
                <span className="w-5 h-5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
              )}
              {t("register_submit")}
            </button>
          </form>

          <p className="text-center text-sm mt-6 text-muted-foreground">
            {t("register_has_account")}{" "}
            <Link
              to="/login"
              className="text-primary font-semibold hover:underline"
            >
              {t("register_login")}
            </Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default Register;
