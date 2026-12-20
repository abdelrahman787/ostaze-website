import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { startKashierCheckout } from "@/lib/kashierCheckout";
import { useLanguage } from "@/contexts/LanguageContext";

interface KashierCheckoutProps {
  sessionRequestId: string; // server computes the amount and checks ownership
  returnUrl?: string;
}

export function KashierCheckout({
  sessionRequestId,
  returnUrl,
}: KashierCheckoutProps) {
  const { lang } = useLanguage();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  const start = useCallback(async () => {
    setFailed(false);
    if (!(await startKashierCheckout({ sessionRequestId }, lang, returnUrl)))
      setFailed(true);
  }, [sessionRequestId, lang, returnUrl]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  if (failed) {
    return (
      <div className="text-center space-y-4 py-8">
        <p className="text-sm text-destructive">
          {lang === "ar"
            ? "تعذّر فتح صفحة الدفع. حاول مرة أخرى."
            : "Couldn't open the payment page. Please try again."}
        </p>
        <button onClick={() => void start()} className="btn-primary text-sm">
          {lang === "ar" ? "إعادة المحاولة" : "Try again"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
      <Loader2 className="animate-spin text-primary" size={28} />
      {lang === "ar"
        ? "جارٍ تحويلك إلى صفحة الدفع الآمنة..."
        : "Redirecting you to the secure payment page..."}
    </div>
  );
}
