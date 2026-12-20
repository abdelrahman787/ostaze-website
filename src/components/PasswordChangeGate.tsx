import { useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";

/**
 * Blocks the app until a user signed in with a temporary password (set by the
 * owner with app_metadata.must_change_password) picks their own. A database
 * trigger clears the flag when the new password is saved.
 */
const PasswordChangeGate = () => {
  const { tr } = useLanguage();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8)
      return setError(
        tr(
          "كلمة المرور لازم تكون 8 حروف على الأقل",
          "Password must be at least 8 characters",
        ),
      );
    if (password !== confirmation)
      return setError(
        tr("كلمتا المرور غير متطابقتين", "Passwords do not match"),
      );
    setSaving(true);
    setError("");
    const { error: updateError } = await supabase.auth.updateUser({
      password,
    });
    if (updateError) {
      setSaving(false);
      return setError(
        /different/i.test(updateError.message)
          ? tr(
              "اختار كلمة مرور غير المؤقتة",
              "Choose a password different from the temporary one",
            )
          : updateError.message,
      );
    }
    // Reload the session so its user no longer carries the flag, and end any
    // other session that was opened with the temporary password.
    await supabase.auth.refreshSession();
    await supabase.auth.signOut({ scope: "others" });
    setSaving(false);
    setDone(true);
  };

  if (done) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-change-title"
        className="card-base p-8 w-full max-w-md space-y-5"
      >
        <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
          <KeyRound size={26} />
        </div>
        <div className="text-center">
          <h2 id="password-change-title" className="text-2xl font-extrabold">
            {tr("غيّر كلمة المرور", "Change your password")}
          </h2>
          <p className="text-sm text-muted-foreground mt-2">
            {tr(
              "دخلت بكلمة مرور مؤقتة. اختار كلمة مرور جديدة عشان تكمل.",
              "You signed in with a temporary password. Choose a new one to continue.",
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
        {error && (
          <p className="text-sm font-bold text-destructive" role="alert">
            {error}
          </p>
        )}
        <button
          className="btn-primary w-full flex items-center justify-center gap-2"
          disabled={saving}
        >
          {saving && <Loader2 size={16} className="animate-spin" />}
          {tr("حفظ كلمة المرور", "Save password")}
        </button>
      </form>
    </div>
  );
};

export default PasswordChangeGate;
