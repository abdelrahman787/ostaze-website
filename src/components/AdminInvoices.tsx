import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage, type Tr } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import {
  Loader2,
  CreditCard,
  Search,
  FileText,
  TrendingUp,
  DollarSign,
  RefreshCw,
  Printer,
  GraduationCap,
} from "lucide-react";
import { motion } from "framer-motion";
import { SITE } from "@/config/site";

/**
 * Invoices are the Kashier payments themselves (one row per payment), joined to
 * the student, what was bought and the sessions/tutors it paid for.
 */

interface PaymentRow {
  id: string;
  purpose: string;
  student_id: string | null;
  session_request_id: string | null;
  igcse_course_id: string | null;
  course_id: string | null;
  quantity: number;
  item_description: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  amount: number;
  currency: string;
  status: string;
  method: string | null;
  transaction_id: string | null;
  note: string | null;
  created_by: string | null;
  expires_at: string | null;
  paid_at: string | null;
  created_at: string;
}

interface Contact {
  user_id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
}

interface SessionInfo {
  id: string;
  subject: string | null;
  preferred_date: string | null;
  preferred_time: string | null;
  status: string;
  teacher_id: string | null;
}

interface Invoice extends PaymentRow {
  number: string;
  student: Contact | null;
  item: string;
  state: "paid" | "pending" | "failed" | "expired";
  credit: { total: number; used: number } | null;
  sessions: SessionInfo[];
}

type Pair = { ar: string; en: string };

const STATE_META: Record<Invoice["state"], { label: Pair; cls: string }> = {
  paid: {
    label: { ar: "مدفوعة", en: "Paid" },
    cls: "bg-success/10 text-success",
  },
  pending: {
    label: { ar: "بانتظار الدفع", en: "Awaiting payment" },
    cls: "bg-warning/10 text-warning",
  },
  failed: {
    label: { ar: "فشل الدفع", en: "Payment failed" },
    cls: "bg-destructive/10 text-destructive",
  },
  expired: {
    label: { ar: "انتهت الصلاحية", en: "Expired" },
    cls: "bg-muted text-muted-foreground",
  },
};

const SESSION_STATUS: Record<string, Pair> = {
  pending_payment: { ar: "بانتظار الدفع", en: "Awaiting payment" },
  paid_awaiting_assignment: {
    ar: "بانتظار تعيين مدرس",
    en: "Awaiting tutor assignment",
  },
  assigned: { ar: "تم التعيين", en: "Assigned" },
  confirmed: { ar: "مؤكدة", en: "Confirmed" },
  completed: { ar: "مكتملة", en: "Completed" },
  cancelled: { ar: "ملغاة", en: "Cancelled" },
};

const locale = (lang: string) => (lang === "ar" ? "ar-EG" : "en-GB");

const money = (v: number, lang: string) =>
  `${new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 2 }).format(v)} ${lang === "ar" ? "ج.م" : "EGP"}`;

const fmtDate = (d: string | null, lang: string) =>
  d
    ? new Date(d).toLocaleDateString(locale(lang), {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";

const esc = (s: string | null | undefined) =>
  (s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

function invoiceState(p: PaymentRow): Invoice["state"] {
  if (p.status === "paid") return "paid";
  if (p.status === "failed") return "failed";
  if (p.expires_at && new Date(p.expires_at).getTime() < Date.now())
    return "expired";
  return "pending";
}

/** Printable A4 invoice in the current UI language (browser print → PDF). */
function printInvoice(
  inv: Invoice,
  teacherName: (id: string) => string,
  tr: Tr,
  lang: string,
) {
  const w = window.open("", "_blank", "width=820,height=1000");
  if (!w)
    return toast.error(
      tr(
        "المتصفح منع فتح نافذة الطباعة.",
        "The browser blocked the print window.",
      ),
    );
  const ar = lang === "ar";
  const pick = (p: Pair | undefined, fallback: string) =>
    p ? (ar ? p.ar : p.en) : fallback;
  const unit = inv.amount / Math.max(inv.quantity, 1);
  const sessions = inv.sessions
    .map(
      (s) =>
        `<li>${esc(s.subject || tr("حصة", "Session"))} — ${esc(s.preferred_date || "")} ${esc((s.preferred_time || "").slice(0, 5))} — ${esc(s.teacher_id ? teacherName(s.teacher_id) : tr("المدرس يتحدد لاحقًا", "Tutor to be assigned"))} (${esc(pick(SESSION_STATUS[s.status], s.status))})</li>`,
    )
    .join("");
  w.document
    .write(`<!doctype html><html dir="${ar ? "rtl" : "ltr"}" lang="${lang}"><head><meta charset="utf-8">
<title>${tr("فاتورة", "Invoice")} ${esc(inv.number)}</title>
<style>
body{font-family:Tahoma,Arial,sans-serif;color:#1b2a4a;margin:32px}
h1{margin:0;color:#e84e0f}.muted{color:#667}.row{display:flex;justify-content:space-between;gap:24px}
table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #ddd;padding:8px;text-align:start}
th{background:#f5f5f5}.total{font-size:18px;font-weight:bold}.badge{display:inline-block;padding:2px 10px;border-radius:12px;background:#eee}
</style></head><body>
<div class="row"><div><h1>${esc(SITE.name)}${ar ? ` — ${esc(SITE.alternateNameAr)}` : ""}</h1>
<div class="muted">${esc(SITE.url)} · ${esc(SITE.email)} · <span dir="ltr">${esc(SITE.phoneDisplay)}</span></div></div>
<div><b>${tr("فاتورة رقم:", "Invoice no.:")}</b> ${esc(inv.number)}<br><b>${tr("التاريخ:", "Date:")}</b> ${esc(fmtDate(inv.paid_at || inv.created_at, lang))}<br>
<span class="badge">${esc(pick(STATE_META[inv.state].label, inv.state))}</span></div></div>
<h3>${tr("بيانات الطالب", "Student")}</h3>
<div>${esc(inv.student?.full_name || inv.customer_name || "—")}<br>
<span dir="ltr">${esc(inv.student?.phone || inv.customer_phone || "")}</span><br>
<span dir="ltr">${esc(inv.student?.email || "")}</span></div>
<table><thead><tr><th>${tr("البيان", "Item")}</th><th>${tr("الكمية", "Qty")}</th><th>${tr("سعر الوحدة", "Unit price")}</th><th>${tr("الإجمالي", "Total")}</th></tr></thead>
<tbody><tr><td>${esc(inv.item)}</td><td>${inv.quantity}</td><td>${esc(money(unit, lang))}</td><td>${esc(money(inv.amount, lang))}</td></tr></tbody></table>
<p class="total">${tr("الإجمالي:", "Total:")} ${esc(money(inv.amount, lang))}</p>
${sessions ? `<h3>${tr("الحصص المرتبطة", "Linked sessions")}</h3><ul>${sessions}</ul>` : ""}
<p class="muted">${tr("طريقة الدفع:", "Payment method:")} Kashier${inv.method ? ` (${esc(inv.method)})` : ""}${inv.transaction_id ? ` · ${tr("رقم العملية:", "Transaction:")} <span dir="ltr">${esc(inv.transaction_id)}</span>` : ""}</p>
<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

const AdminInvoices = () => {
  const { tr, d, lang } = useLanguage();
  const [tab, setTab] = useState<"invoices" | "reports">("invoices");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [earnings, setEarnings] = useState({ pending: 0, paid: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<string>("all");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const { data: pays, error } = await supabase
        .from("payments")
        .select(
          "id, purpose, student_id, session_request_id, igcse_course_id, course_id, quantity, item_description, customer_name, customer_phone, amount, currency, status, method, transaction_id, note, created_by, expires_at, paid_at, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      const rows = (pays as PaymentRow[]) || [];
      const ids = rows.map((p) => p.id);
      const studentIds = [
        ...new Set(rows.map((p) => p.student_id).filter(Boolean)),
      ] as string[];

      const [contactsRes, creditsRes, igcseRes, coursesRes, txRes] =
        await Promise.all([
          studentIds.length
            ? supabase.rpc("admin_search_students", { _ids: studentIds })
            : Promise.resolve({ data: [] as Contact[] }),
          ids.length
            ? supabase
                .from("session_credits")
                .select("id, payment_id, total, used")
                .in("payment_id", ids)
            : Promise.resolve({ data: [] }),
          supabase.from("igcse_courses").select("id, title, title_ar"),
          supabase.from("courses").select("id, title"),
          supabase
            .from("teacher_transactions")
            .select("amount, status")
            .eq("type", "earning"),
        ]);

      const credits = (creditsRes.data || []) as {
        id: string;
        payment_id: string;
        total: number;
        used: number;
      }[];
      const creditIds = credits.map((c) => c.id);
      const directIds = rows
        .map((p) => p.session_request_id)
        .filter(Boolean) as string[];
      const { data: srs } =
        creditIds.length || directIds.length
          ? await supabase
              .from("session_requests")
              .select(
                "id, subject, preferred_date, preferred_time, status, teacher_id, credit_id",
              )
              .or(
                [
                  creditIds.length
                    ? `credit_id.in.(${creditIds.join(",")})`
                    : "",
                  directIds.length ? `id.in.(${directIds.join(",")})` : "",
                ]
                  .filter(Boolean)
                  .join(","),
              )
          : { data: [] };
      const sessions = (srs || []) as (SessionInfo & {
        credit_id: string | null;
      })[];

      const teacherIds = [
        ...new Set(sessions.map((s) => s.teacher_id).filter(Boolean)),
      ] as string[];
      const { data: tProfiles } = teacherIds.length
        ? await supabase.rpc("get_public_profiles", { _user_ids: teacherIds })
        : { data: [] };
      setNames(
        new Map(
          (tProfiles || []).map(
            (p: { user_id: string; full_name: string | null }) => [
              p.user_id,
              p.full_name || "—",
            ],
          ),
        ),
      );

      const contacts = new Map(
        ((contactsRes.data || []) as Contact[]).map((c) => [c.user_id, c]),
      );
      const igcse = new Map(
        (igcseRes.data || []).map((c) => [c.id, c.title_ar || c.title]),
      );
      const recorded = new Map(
        (coursesRes.data || []).map((c) => [c.id, c.title]),
      );
      const creditByPayment = new Map(credits.map((c) => [c.payment_id, c]));

      setInvoices(
        rows.map((p) => {
          const credit = creditByPayment.get(p.id) ?? null;
          const linked = sessions.filter(
            (s) =>
              (credit && s.credit_id === credit.id) ||
              s.id === p.session_request_id,
          );
          const item =
            p.purpose === "igcse_course"
              ? `${tr("كورس IGCSE", "IGCSE course")}: ${igcse.get(p.igcse_course_id || "") || p.igcse_course_id}`
              : p.purpose === "course"
                ? `${tr("كورس مسجّل", "Recorded course")}: ${recorded.get(p.course_id || "") || "—"}`
                : p.purpose === "custom"
                  ? p.item_description || tr("دفعة مخصصة", "Custom payment")
                  : p.quantity > 1
                    ? tr(
                        `باقة ${p.quantity} حصص خاصة`,
                        `${p.quantity} private sessions`,
                      )
                    : tr("حصة خاصة", "Private session");
          return {
            ...p,
            number: `OST-${p.id.slice(0, 8).toUpperCase()}`,
            student: p.student_id ? (contacts.get(p.student_id) ?? null) : null,
            item,
            state: invoiceState(p),
            credit: credit ? { total: credit.total, used: credit.used } : null,
            sessions: linked,
          };
        }),
      );

      const tx = (txRes.data || []) as { amount: number; status: string }[];
      setEarnings({
        pending: tx
          .filter((t) => t.status === "pending")
          .reduce((s, t) => s + Number(t.amount), 0),
        paid: tx
          .filter((t) => t.status === "completed")
          .reduce((s, t) => s + Number(t.amount), 0),
      });
    } catch (caught) {
      toast.error(
        tr("تعذر تحميل الفواتير: ", "Couldn't load invoices: ") +
          (caught as Error).message,
      );
    }
    setLoading(false);
  }, [tr]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const teacherName = useCallback(
    (id: string) => names.get(id) || "—",
    [names],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (stateFilter !== "all" && inv.state !== stateFilter) return false;
      if (!q) return true;
      return [
        inv.number,
        inv.item,
        inv.student?.full_name,
        inv.student?.phone,
        inv.student?.email,
        inv.customer_name,
        inv.customer_phone,
        inv.transaction_id,
      ].some((v) => v?.toLowerCase().includes(q));
    });
  }, [invoices, search, stateFilter]);

  const stats = useMemo(() => {
    const paid = invoices.filter((i) => i.state === "paid");
    const revenue = paid.reduce((s, i) => s + Number(i.amount), 0);
    const byPurpose = (purpose: string) =>
      paid
        .filter((i) => i.purpose === purpose)
        .reduce((s, i) => s + Number(i.amount), 0);
    return {
      total: invoices.length,
      paid: paid.length,
      pending: invoices.filter((i) => i.state === "pending").length,
      revenue,
      sessions: byPurpose("session"),
      igcse: byPurpose("igcse_course"),
      courses: byPurpose("course"),
      custom: byPurpose("custom"),
    };
  }, [invoices]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: tr("إجمالي الفواتير", "Total invoices"),
            value: String(stats.total),
            icon: FileText,
            color: "bg-primary/10 text-primary",
          },
          {
            label: tr("مدفوعة", "Paid"),
            value: String(stats.paid),
            icon: CreditCard,
            color: "bg-success/10 text-success",
          },
          {
            label: tr("بانتظار الدفع", "Awaiting payment"),
            value: String(stats.pending),
            icon: RefreshCw,
            color: "bg-warning/10 text-warning",
          },
          {
            label: tr("إجمالي الإيرادات", "Total revenue"),
            value: money(stats.revenue, lang),
            icon: DollarSign,
            color: "bg-accent text-accent-foreground",
          },
        ].map((s) => (
          <div key={s.label} className="card-base p-5">
            <div className="flex items-center gap-3">
              <motion.div
                whileHover={{ scale: 1.15, rotate: 10 }}
                className={`icon-box ${s.color}`}
              >
                <s.icon size={20} />
              </motion.div>
              <div>
                <div className="text-xl font-black">{s.value}</div>
                <div className="text-muted-foreground text-xs">{s.label}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-2 border-b">
        <button
          onClick={() => setTab("invoices")}
          className={`px-4 py-2 text-sm font-bold border-b-2 transition-colors ${tab === "invoices" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <CreditCard size={14} className="inline me-1" />{" "}
          {tr("الفواتير", "Invoices")}
        </button>
        <button
          onClick={() => setTab("reports")}
          className={`px-4 py-2 text-sm font-bold border-b-2 transition-colors ${tab === "reports" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <TrendingUp size={14} className="inline me-1" />{" "}
          {tr("التقارير", "Reports")}
        </button>
      </div>

      {tab === "invoices" && (
        <>
          <div className="card-base p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={16}
                className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(
                  "ابحث برقم الفاتورة أو الطالب أو الرقم أو الإيميل...",
                  "Search by invoice no., student, phone or email...",
                )}
                className="input-base !ps-10 !py-2.5 text-sm"
              />
            </div>
            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="input-base !py-2.5 text-sm !w-auto min-w-[140px]"
            >
              <option value="all">{tr("كل الحالات", "All statuses")}</option>
              {Object.entries(STATE_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {d(v.label)}
                </option>
              ))}
            </select>
            <button
              onClick={() => void fetchData()}
              className="btn-outline !py-2.5 text-sm flex items-center gap-2"
            >
              <RefreshCw size={14} /> {tr("تحديث", "Refresh")}
            </button>
          </div>

          <div className="card-base p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-extrabold text-lg">
                {tr("قائمة الفواتير", "Invoice list")}
              </h3>
              <span className="text-xs text-muted-foreground">
                {filtered.length} / {invoices.length}
              </span>
            </div>
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="animate-spin text-primary" size={24} />
              </div>
            ) : filtered.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-6">
                {tr("لا توجد فواتير", "No invoices")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-muted-foreground text-xs">
                      <th className="text-start py-2 px-2">
                        {tr("الفاتورة", "Invoice")}
                      </th>
                      <th className="text-start py-2 px-2">
                        {tr("الطالب", "Student")}
                      </th>
                      <th className="text-start py-2 px-2">
                        {tr("البيان", "Item")}
                      </th>
                      <th className="text-start py-2 px-2">
                        {tr("الحصص والمدرس", "Sessions & tutor")}
                      </th>
                      <th className="text-start py-2 px-2">
                        {tr("المبلغ", "Amount")}
                      </th>
                      <th className="text-start py-2 px-2">
                        {tr("الحالة", "Status")}
                      </th>
                      <th className="py-2 px-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((inv) => (
                      <tr
                        key={inv.id}
                        className="border-b last:border-0 align-top"
                      >
                        <td className="py-2 px-2 whitespace-nowrap">
                          <div className="font-bold" dir="ltr">
                            {inv.number}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {fmtDate(inv.paid_at || inv.created_at, lang)}
                          </div>
                        </td>
                        <td className="py-2 px-2">
                          <div className="font-medium">
                            {inv.student?.full_name || inv.customer_name || "—"}
                          </div>
                          <div
                            className="text-[11px] text-muted-foreground"
                            dir="ltr"
                          >
                            {inv.student?.phone || inv.customer_phone}
                          </div>
                          <div
                            className="text-[11px] text-muted-foreground"
                            dir="ltr"
                          >
                            {inv.student?.email}
                          </div>
                        </td>
                        <td className="py-2 px-2">
                          {inv.item}
                          {inv.note && (
                            <div className="text-[11px] text-muted-foreground">
                              {inv.note}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-xs">
                          {inv.credit && (
                            <div className="text-muted-foreground mb-1">
                              {tr("اتحجز", "Booked")} {inv.credit.used}{" "}
                              {tr("من", "of")} {inv.credit.total}
                            </div>
                          )}
                          {inv.sessions.map((s) => (
                            <div key={s.id} className="flex items-center gap-1">
                              <GraduationCap
                                size={11}
                                className="text-primary shrink-0"
                              />
                              <span>
                                {s.teacher_id
                                  ? teacherName(s.teacher_id)
                                  : tr("بدون مدرس", "No tutor")}{" "}
                                · {s.preferred_date || "—"} ·{" "}
                                {d(SESSION_STATUS[s.status]) || s.status}
                              </span>
                            </div>
                          ))}
                          {!inv.credit && inv.sessions.length === 0 && "—"}
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap font-bold">
                          {money(Number(inv.amount), lang)}
                        </td>
                        <td className="py-2 px-2">
                          <span
                            className={`px-2 py-1 rounded-full text-xs font-bold whitespace-nowrap ${STATE_META[inv.state].cls}`}
                          >
                            {d(STATE_META[inv.state].label)}
                          </span>
                        </td>
                        <td className="py-2 px-2">
                          <button
                            onClick={() =>
                              printInvoice(inv, teacherName, tr, lang)
                            }
                            className="text-xs font-bold text-primary hover:underline flex items-center gap-1 whitespace-nowrap"
                          >
                            <Printer size={12} />{" "}
                            {tr("طباعة / PDF", "Print / PDF")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {tab === "reports" && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card-base p-6 space-y-2">
            <h3 className="font-extrabold text-lg mb-2">
              {tr("الإيرادات المدفوعة", "Paid revenue")}
            </h3>
            {[
              [tr("الحصص الخاصة", "Private sessions"), stats.sessions],
              [tr("كورسات IGCSE", "IGCSE courses"), stats.igcse],
              [tr("الكورسات المسجّلة", "Recorded courses"), stats.courses],
              [tr("مدفوعات مخصصة", "Custom payments"), stats.custom],
            ].map(([label, v]) => (
              <div
                key={label as string}
                className="flex justify-between text-sm"
              >
                <span className="text-muted-foreground">{label}</span>
                <strong>{money(v as number, lang)}</strong>
              </div>
            ))}
            <div className="flex justify-between border-t pt-2 font-black">
              <span>{tr("الإجمالي", "Total")}</span>
              <span>{money(stats.revenue, lang)}</span>
            </div>
          </div>
          <div className="card-base p-6 space-y-2">
            <h3 className="font-extrabold text-lg mb-2">
              {tr("مستحقات المدرسين", "Tutor earnings")}
            </h3>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                {tr("مستحقة (لم تُصرف)", "Owed (not paid out)")}
              </span>
              <strong>{money(earnings.pending, lang)}</strong>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                {tr("تم صرفها", "Paid out")}
              </span>
              <strong>{money(earnings.paid, lang)}</strong>
            </div>
            <div className="flex justify-between border-t pt-2 font-black">
              <span>
                {tr(
                  "صافي المنصة (الإيرادات − المستحقات)",
                  "Platform net (revenue − earnings)",
                )}
              </span>
              <span>
                {money(stats.revenue - earnings.pending - earnings.paid, lang)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {tr(
                "المدرس بيستحق 50% من سعر كل حصة مدفوعة أول ما يتعيّن عليها، والمستحقات بتظهر في تبويب ماليات المدرسين.",
                "A tutor earns 50% of each paid session's price once assigned to it; earnings appear in the Tutor finances tab.",
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminInvoices;
