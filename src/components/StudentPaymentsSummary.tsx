import { useEffect, useState } from "react";
import { CreditCard, ExternalLink, Wallet } from "lucide-react";
import { Link } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSessionCredits } from "@/lib/sessionCredits";

interface PaymentRow {
  id: string;
  purpose: string;
  quantity: number;
  item_description: string | null;
  amount: number;
  status: string;
  payment_url: string | null;
  expires_at: string | null;
  paid_at: string | null;
  created_at: string;
}

/**
 * The student's side of payments: paid sessions still to book (credits), links
 * waiting for payment, and what they paid — the same rows admins see as invoices.
 */
export default function StudentPaymentsSummary() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const ar = lang === "ar";
  const credits = useSessionCredits(user?.id);
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("payments")
      .select(
        "id, purpose, quantity, item_description, amount, status, payment_url, expires_at, paid_at, created_at",
      )
      .eq("student_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => setPayments((data as PaymentRow[]) || []));
  }, [user]);

  const now = Date.now();
  const open = payments.filter(
    (p) =>
      p.status === "created" &&
      p.payment_url &&
      p.expires_at &&
      new Date(p.expires_at).getTime() > now,
  );
  const paid = payments.filter((p) => p.status === "paid");
  if (!credits.remaining && !open.length && !paid.length) return null;

  const label = (p: PaymentRow) =>
    p.purpose === "igcse_course"
      ? ar
        ? "كورس IGCSE"
        : "IGCSE course"
      : p.purpose === "course"
        ? ar
          ? "كورس مسجّل"
          : "Recorded course"
        : p.purpose === "custom"
          ? p.item_description || (ar ? "دفعة" : "Payment")
          : ar
            ? p.quantity > 1
              ? `${p.quantity} حصص خاصة`
              : "حصة خاصة"
            : `${p.quantity} private session(s)`;
  const money = (v: number) =>
    `${Number(v).toLocaleString(ar ? "ar-EG" : "en-US")} ${ar ? "ج.م" : "EGP"}`;

  return (
    <div className="space-y-3 mb-6">
      {credits.remaining > 0 && (
        <div className="card-base p-4 flex flex-wrap items-center justify-between gap-3 border-success/40 bg-success/5">
          <div className="flex items-center gap-2">
            <Wallet size={18} className="text-success" />
            <span className="font-bold text-sm">
              {ar
                ? `عندك ${credits.remaining} حصة مدفوعة في رصيدك`
                : `You have ${credits.remaining} paid session(s) to book`}
            </span>
          </div>
          <Link to="/teachers" className="btn-primary !py-2 text-sm">
            {ar ? "احجز من رصيدك" : "Book from your credit"}
          </Link>
        </div>
      )}

      {open.map((p) => (
        <div
          key={p.id}
          className="card-base p-4 flex flex-wrap items-center justify-between gap-3 border-warning/40 bg-warning/5"
        >
          <div className="text-sm">
            <div className="font-bold">
              {ar ? "بانتظار الدفع: " : "Awaiting payment: "}
              {label(p)}
            </div>
            <div className="text-xs text-muted-foreground">
              {money(p.amount)}
            </div>
          </div>
          <a
            href={p.payment_url!}
            className="btn-primary !py-2 text-sm inline-flex items-center gap-1"
          >
            <CreditCard size={14} /> {ar ? "ادفع الآن" : "Pay now"}
            <ExternalLink size={12} />
          </a>
        </div>
      ))}

      {paid.length > 0 && (
        <details className="card-base p-4">
          <summary className="font-bold text-sm cursor-pointer">
            {ar ? `مدفوعاتي (${paid.length})` : `My payments (${paid.length})`}
          </summary>
          <ul className="mt-3 space-y-2 text-sm">
            {paid.map((p) => (
              <li
                key={p.id}
                className="flex justify-between gap-3 border-b border-border last:border-0 pb-2"
              >
                <span>
                  {label(p)}
                  <span className="block text-xs text-muted-foreground">
                    {new Date(p.paid_at || p.created_at).toLocaleDateString(
                      ar ? "ar-EG" : "en-US",
                    )}{" "}
                    · OST-{p.id.slice(0, 8).toUpperCase()}
                  </span>
                </span>
                <strong className="whitespace-nowrap">{money(p.amount)}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
