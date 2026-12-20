import { useEffect, useState } from "react";
import { useSearchParams, Link } from "@/lib/router-compat";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { CheckCircle, Loader2, Mail, XCircle } from "lucide-react";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import NoIndex from "@/components/NoIndex";

type ReturnState =
  | "checking"
  | "paid"
  | "failed"
  | "pending"
  | "missing"
  // Paid from an admin-made link without signing in (WhatsApp customer)
  | "guest";

const POLL_MS = 2000;
const MAX_POLLS = 20;

export default function CheckoutReturn() {
  const [searchParams] = useSearchParams();
  const paymentId = searchParams.get("payment");
  // Kashier's redirect params are untrusted; used only to show a failure sooner.
  const redirectFailed =
    (searchParams.get("paymentStatus") ?? "").toUpperCase() === "FAILURE";
  const { t, lang } = useLanguage();
  const { user, loading } = useAuth();
  const [state, setState] = useState<ReturnState>(
    paymentId ? "checking" : "missing",
  );
  const [mode, setMode] = useState<string | null>(null);
  const [purpose, setPurpose] = useState<string | null>(null);

  // Only the signed webhook marks a payment paid; poll our own record for it.
  useEffect(() => {
    if (!paymentId || loading) return;
    if (!user) {
      setState("guest");
      return;
    }
    let cancelled = false;
    let polls = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      const { data } = await supabase
        .from("payments")
        .select("status, environment, purpose")
        .eq("id", paymentId)
        .maybeSingle();
      if (cancelled) return;
      if (!data) {
        setState("missing");
        return;
      }
      setMode(data.environment);
      setPurpose(data.purpose);
      if (data.status === "paid") return setState("paid");
      if (data.status === "failed" || (redirectFailed && polls >= 2))
        return setState("failed");
      polls += 1;
      if (polls >= MAX_POLLS) return setState("pending");
      timer = setTimeout(check, POLL_MS);
    };
    void check();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [paymentId, user, loading, redirectFailed]);

  return (
    <>
      <NoIndex title="Checkout" />
      <PaymentTestModeBanner mode={mode} />
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="card-base p-8 max-w-md text-center space-y-4">
          {state === "checking" ? (
            <>
              <Loader2
                className="mx-auto animate-spin text-primary"
                size={48}
              />
              <p className="text-muted-foreground">
                {lang === "ar"
                  ? "جارٍ التأكد من عملية الدفع..."
                  : "Confirming your payment..."}
              </p>
            </>
          ) : state === "pending" ? (
            <>
              <Loader2 className="mx-auto text-primary" size={48} />
              <h1 className="text-xl font-extrabold">
                {lang === "ar"
                  ? "الدفع قيد المراجعة"
                  : "Payment is being processed"}
              </h1>
              <p className="text-muted-foreground leading-relaxed">
                {lang === "ar"
                  ? "لم يصلنا تأكيد الدفع بعد. ستتحدث حالة الحجز تلقائياً في صفحة حجوزاتي فور وصوله."
                  : "We haven't received the payment confirmation yet. Your booking status will update automatically in My bookings once it arrives."}
              </p>
            </>
          ) : state === "failed" ? (
            <>
              <XCircle className="mx-auto text-destructive" size={56} />
              <h1 className="text-2xl font-extrabold">
                {lang === "ar"
                  ? "لم تتم عملية الدفع"
                  : "Payment was not completed"}
              </h1>
              <p className="text-muted-foreground leading-relaxed">
                {lang === "ar"
                  ? "لم يتم خصم أي مبلغ. يمكنك المحاولة مرة أخرى من صفحة حجوزاتي."
                  : "You were not charged. You can try again from My bookings."}
              </p>
            </>
          ) : state === "guest" ? (
            <>
              <CheckCircle className="mx-auto text-primary" size={56} />
              <h1 className="text-2xl font-extrabold">
                {lang === "ar" ? "شكرًا لك" : "Thank you"}
              </h1>
              <p className="text-muted-foreground leading-relaxed">
                {lang === "ar"
                  ? "لو تمت عملية الدفع بنجاح، هيتواصل معاك فريق أستاذي على واتساب لتأكيد التفاصيل."
                  : "If your payment went through, the Ostaze team will contact you on WhatsApp to confirm the details."}
              </p>
            </>
          ) : state === "paid" && purpose === "igcse_course" ? (
            <>
              <CheckCircle className="mx-auto text-success" size={56} />
              <h1 className="text-2xl font-extrabold">
                {lang === "ar"
                  ? "تم الاشتراك في الكورس ✅"
                  : "You're enrolled ✅"}
              </h1>
              <p className="text-muted-foreground leading-relaxed">
                {lang === "ar"
                  ? "تم استلام الدفع وتأكيد اشتراكك. هيتواصل معاك فريقنا بمواعيد الحصص ورابط الدخول."
                  : "Payment received and your enrollment is confirmed. Our team will send you the class schedule and joining link."}
              </p>
            </>
          ) : state === "paid" ? (
            <>
              <CheckCircle className="mx-auto text-success" size={56} />
              <h1 className="text-2xl font-extrabold">
                {lang === "ar"
                  ? "تم حجز المحاضرة بنجاح ✅"
                  : "Lecture booked successfully ✅"}
              </h1>
              <p className="text-muted-foreground leading-relaxed">
                {lang === "ar"
                  ? "تم استلام الدفع وحجز المحاضرة. ستصلك رسالة على بريدك الإلكتروني بالتفاصيل ورابط المحاضرة فور تأكيد الإدارة وتعيين المدرس المناسب."
                  : "Payment received and your lecture is booked. You'll get an email with the details and meeting link as soon as the admin confirms and assigns a tutor."}
              </p>
              <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground bg-secondary/60 rounded-xl py-2.5 px-3">
                <Mail size={14} className="text-primary" />
                {lang === "ar"
                  ? "راجع بريدك الإلكتروني خلال الساعات القادمة"
                  : "Check your email in the next few hours"}
              </div>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-extrabold">
                {t("payment_error_title") || "Something went wrong"}
              </h1>
              <p className="text-muted-foreground">
                {t("payment_error_msg") || "No session information found."}
              </p>
            </>
          )}
          {state !== "guest" && (
            <Link to="/my-bookings" className="btn-primary inline-block mt-4">
              {lang === "ar" ? "حجوزاتي" : "My bookings"}
            </Link>
          )}
          <p className="text-[11px] text-muted-foreground mt-4 leading-relaxed">
            {t("checkout_terms_agree")}{" "}
            <Link to="/terms" className="text-primary hover:underline">
              {t("checkout_terms_link")}
            </Link>
            {" · "}
            <Link to="/refund" className="text-primary hover:underline">
              {t("checkout_refund_link")}
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
