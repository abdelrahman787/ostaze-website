import { useState } from "react";
import { Link } from "@/lib/router-compat";
import { useLanguage } from "@/contexts/LanguageContext";
import { KeyRound, Mail } from "lucide-react";
import { motion } from "framer-motion";
import NoIndex from "@/components/NoIndex";
import { getRecoveryAuthClient } from "@/lib/recoveryAuth";
import { getRecoveryCallbackUrl } from "@/lib/passwordRecovery";

const ForgotPassword = () => {
  const { t, lang } = useLanguage();
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [requestFailed, setRequestFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setRequestFailed(false);
    try {
      const { error } =
        await getRecoveryAuthClient().auth.resetPasswordForEmail(email, {
          redirectTo: getRecoveryCallbackUrl(window.location.origin),
        });
      const ref = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split(
        ".",
      )[0];
      console.info(
        "[recovery] requesting origin:",
        window.location.origin,
        "callback origin:",
        new URL(getRecoveryCallbackUrl(window.location.origin)).origin,
        "verifier stored:",
        Boolean(
          window.localStorage.getItem(`sb-${ref}-auth-token-code-verifier`),
        ),
      );
      if (error) setRequestFailed(true);
      else setSent(true);
    } catch {
      setRequestFailed(true);
    }
    setLoading(false);
  };

  return (
    <div className="hero-gradient min-h-screen flex items-center justify-center p-4">
      <NoIndex title="Forgot Password" />
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="card-base p-10 w-full max-w-md text-center"
      >
        <motion.div
          whileHover={{ scale: 1.1, rotate: 15 }}
          className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4"
        >
          <KeyRound size={28} />
        </motion.div>
        <h1 className="text-2xl font-extrabold mb-2">{t("forgot_title")}</h1>
        <p className="text-muted-foreground text-sm mb-6">
          {t("forgot_subtitle")}
        </p>

        {sent ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <motion.div
              whileHover={{ scale: 1.1 }}
              className="w-16 h-16 rounded-2xl bg-success/10 text-success flex items-center justify-center mx-auto mb-4"
            >
              <Mail size={28} />
            </motion.div>
            <p className="text-muted-foreground mb-6">
              {t("forgot_sent")}{" "}
              <strong className="text-foreground">{email}</strong>
            </p>
            <Link to="/login" className="btn-primary inline-block">
              {t("forgot_back")}
            </Link>
          </motion.div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-start">
            {requestFailed && (
              <p role="alert" className="text-sm text-destructive text-center">
                {lang === "ar"
                  ? "تعذر إرسال رابط إعادة التعيين الآن. حاول مرة أخرى لاحقًا."
                  : "We couldn't send a reset link right now. Please try again later."}
              </p>
            )}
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
                />
              </div>
            </div>
            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              type="submit"
              disabled={loading}
              aria-disabled={loading}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {loading && (
                <span className="w-5 h-5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
              )}
              {t("forgot_submit")}
            </motion.button>
            <Link
              to="/login"
              className="block text-center text-primary text-sm font-semibold hover:underline"
            >
              {t("forgot_back")}
            </Link>
          </form>
        )}
      </motion.div>
    </div>
  );
};

export default ForgotPassword;
