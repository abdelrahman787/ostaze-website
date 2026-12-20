import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useNavigate } from "@/lib/router-compat";
import { startKashierCheckout } from "@/lib/kashierCheckout";

/** Enroll in an IGCSE course by paying its price on Kashier (server-priced). */
export function IgcsePayButton({
  courseId,
  className = "btn-primary text-center",
}: {
  courseId: string;
  className?: string;
}) {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const ar = lang === "ar";

  const onClick = async () => {
    if (!user) {
      toast.info(
        ar ? "سجّل الدخول أولاً لإتمام الاشتراك" : "Sign in to enroll",
      );
      navigate("/login", { state: { from: window.location.pathname } });
      return;
    }
    setBusy(true);
    if (!(await startKashierCheckout({ igcseCourseId: courseId }, lang))) {
      setBusy(false);
      toast.error(
        ar
          ? "تعذّر فتح صفحة الدفع. ربما أنت مشترك بالفعل، أو حاول مرة أخرى."
          : "Couldn't open the payment page. You may already be enrolled, or try again.",
      );
    }
  };

  return (
    <button
      type="button"
      onClick={() => void onClick()}
      disabled={busy}
      className={`${className} inline-flex items-center justify-center gap-1.5`}
    >
      {busy && <Loader2 size={15} className="animate-spin" />}
      {ar ? "اشترك وادفع" : "Enroll & pay"}
    </button>
  );
}
