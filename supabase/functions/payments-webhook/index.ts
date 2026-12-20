import { createClient } from "npm:@supabase/supabase-js@2";
import {
  type KashierWebhookData,
  resolveKashierEnv,
  verifyWebhook,
} from "../_shared/kashier.ts";
import { confirmSession } from "../_shared/sessionConfirm.ts";
import { sendWapilotText } from "../_shared/wapilot.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ok = () =>
  new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const env = resolveKashierEnv();
  let event;
  try {
    event = await verifyWebhook(req, env);
  } catch (e) {
    console.error("Webhook rejected:", e instanceof Error ? e.message : e);
    return new Response("Webhook error", { status: 400 });
  }

  console.log(
    "Kashier event:",
    event.event,
    "status:",
    event.data.status,
    "env:",
    env,
  );
  const kind = String(event.event ?? "").toLowerCase();
  if (kind !== "pay" && kind !== "refund" && kind !== "void") return ok();

  try {
    if (kind === "pay") await handlePay(event.data, env);
    else await handleRefund(event.data, env, kind);
    return ok();
  } catch (e) {
    // Non-2xx so Kashier retries; both handlers are idempotent.
    console.error("Webhook processing error:", e);
    const id = event.data.merchantOrderId;
    if (isSuccess(event.data) && id && UUID_RE.test(id))
      await alertOnce(
        id,
        "دفعة وصلت ومتسجلتش تلقائيًا",
        `عملية ${kind} للطلب ${id} وصلت من Kashier لكن حصل خطأ أثناء التسجيل وKashier هيعيد المحاولة. راجعها لو ما اتظبطتش.`,
      );
    return new Response("Processing error", { status: 500 });
  }
});

const isSuccess = (data: KashierWebhookData) =>
  String(data.status ?? "").toUpperCase() === "SUCCESS";

/** Cairo calendar date (YYYY-MM-DD). */
const cairoToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(
    new Date(),
  );

/** In-app notification to every admin, plus WhatsApp to ADMIN_ALERT_WHATSAPP. Never throws. */
async function alertAdmins(title: string, body: string) {
  try {
    const { data: admins } = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    if (admins?.length) {
      const { error } = await supabase.from("notifications").insert(
        admins.map((a) => ({
          user_id: a.user_id,
          type: "payment_problem",
          title,
          body,
        })),
      );
      if (error) console.error("admin alert failed:", error.message);
    }
    const phone = Deno.env.get("ADMIN_ALERT_WHATSAPP");
    if (phone) await sendWapilotText(phone, `⚠️ ${title}\n\n${body}`);
  } catch (e) {
    console.error(
      "admin alert failed:",
      e instanceof Error ? e.message : String(e),
    );
  }
}

/** alertAdmins at most once per payment (claims payments.problem_alerted_at). */
async function alertOnce(
  paymentId: string,
  title: string,
  body: string,
): Promise<boolean> {
  const { data: claimed, error } = await supabase
    .from("payments")
    .update({ problem_alerted_at: new Date().toISOString() })
    .eq("id", paymentId)
    .is("problem_alerted_at", null)
    .select("id");
  if (error) console.error("alert claim failed:", error.message);
  if (!error && !claimed?.length) return false;
  await alertAdmins(title, body);
  return true;
}

/** In-app notification to the student; never throws. */
async function notifyUser(
  userId: string | null,
  type: string,
  title: string,
  body: string,
) {
  if (!userId) return;
  const { error } = await supabase
    .from("notifications")
    .insert({ user_id: userId, type, title, body });
  if (error) console.error("student notification failed:", error.message);
}

async function handlePay(data: KashierWebhookData, env: string) {
  const paymentId = data.merchantOrderId;
  if (!paymentId || !UUID_RE.test(paymentId)) {
    console.log("Unknown merchantOrderId, ignoring:", paymentId);
    return;
  }

  const { data: payment, error } = await supabase
    .from("payments")
    .select(
      "id, purpose, session_request_id, igcse_course_id, course_id, quantity, item_description, student_id, customer_name, customer_phone, environment, amount, currency, status",
    )
    .eq("id", paymentId)
    .maybeSingle();
  if (error) throw error;
  if (!payment) {
    console.log("No payment row for merchantOrderId:", paymentId);
    if (isSuccess(data))
      await alertAdmins(
        "دفعة ناجحة من غير طلب على الموقع",
        `Kashier بلّغ بدفعة ناجحة (${data.amount ?? "?"} ${data.currency ?? ""}) لطلب ${paymentId} مش موجود عندنا. راجعها في لوحة Kashier.`,
      );
    return;
  }
  if (payment.environment !== env) {
    console.error("Environment mismatch for payment", paymentId);
    return;
  }
  // A retry after a partial failure re-runs only the (idempotent) fulfilment.
  if (payment.status === "paid") return fulfil(payment);

  const common = {
    provider_order_id: data.kashierOrderId ?? data.orderReference ?? null,
    method: data.method ?? null,
    last_event: data,
    updated_at: new Date().toISOString(),
  };

  if (String(data.status).toUpperCase() !== "SUCCESS") {
    await supabase
      .from("payments")
      .update({ ...common, status: "failed" })
      .eq("id", payment.id)
      .neq("status", "paid");
    return;
  }

  const amountOk =
    Math.abs(Number(data.amount) - Number(payment.amount)) < 0.005;
  const currencyOk =
    String(data.currency ?? "").toUpperCase() === payment.currency;
  if (!amountOk || !currencyOk) {
    console.error("Amount/currency mismatch for payment", paymentId, {
      got: [data.amount, data.currency],
      expected: [payment.amount, payment.currency],
    });
    await supabase.from("payments").update(common).eq("id", payment.id);
    await alertOnce(
      payment.id,
      "مبلغ الدفعة مختلف عن المطلوب",
      `الطلب ${payment.id}${payment.customer_name ? ` (${payment.customer_name})` : ""}: المطلوب ${payment.amount} ${payment.currency} والمدفوع ${data.amount ?? "?"} ${data.currency ?? ""}. الدفعة ما اتسجلتش؛ راجعها واعمل استرداد أو تسوية يدوي.`,
    );
    return;
  }

  const { data: settled, error: payErr } = await supabase
    .from("payments")
    .update({
      ...common,
      status: "paid",
      transaction_id: data.transactionId ?? null,
      paid_at: new Date().toISOString(),
    })
    .eq("id", payment.id)
    .neq("status", "paid")
    .select("id");
  if (payErr) throw payErr;
  if (settled?.length) await notifyAdmins(payment); // else a concurrent delivery did

  await fulfil(payment);
}

type PaymentRow = {
  id: string;
  purpose: string;
  session_request_id: string | null;
  igcse_course_id: string | null;
  course_id: string | null;
  quantity: number | null;
  item_description: string | null;
  student_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  amount: number | string;
};

/** Delivers what a paid payment bought. Safe to run more than once. */
async function fulfil(payment: PaymentRow) {
  if (payment.purpose === "igcse_course") {
    const { error: enrollErr } = await supabase
      .from("igcse_enrollments")
      .upsert(
        {
          igcse_course_id: payment.igcse_course_id,
          student_id: payment.student_id,
          customer_name: payment.customer_name,
          customer_phone: payment.customer_phone,
          payment_id: payment.id,
        },
        { onConflict: "payment_id", ignoreDuplicates: true },
      );
    if (enrollErr) throw enrollErr;
    if (payment.student_id) {
      const { data: other } = await supabase
        .from("igcse_enrollments")
        .select("id")
        .eq("igcse_course_id", payment.igcse_course_id)
        .eq("student_id", payment.student_id)
        .eq("status", "active")
        .neq("payment_id", payment.id)
        .limit(1);
      if (other?.length)
        await alertOnce(
          payment.id,
          "طالب دفع كورس IGCSE مرتين",
          `${payment.customer_name ?? "طالب"} عنده اشتراك فعّال في نفس الكورس ودفع تاني (${payment.amount} ج.م، الطلب ${payment.id}). راجع الاسترداد.`,
        );
    }
    return;
  }

  if (payment.purpose === "course") {
    // Guests without a matching account are enrolled by an admin by hand.
    if (!payment.student_id) return;
    const { error: enrollErr } = await supabase
      .from("course_enrollments")
      .upsert(
        {
          course_id: payment.course_id,
          student_id: payment.student_id,
          status: "active",
          amount_paid: payment.amount,
          payment_provider: "kashier",
          payment_id: payment.id,
        },
        { onConflict: "course_id,student_id" },
      );
    if (enrollErr) throw enrollErr;
    return;
  }

  // Custom items are fulfilled by the admin who agreed them.
  if (payment.purpose === "custom") return;

  // Paid private sessions become credits; a session booked with the payment
  // draws the first one, the rest are booked later (book_session_with_credit).
  let creditId: string | null = null;
  if (payment.student_id) {
    const { error: creditErr } = await supabase.from("session_credits").upsert(
      {
        student_id: payment.student_id,
        payment_id: payment.id,
        total: payment.quantity ?? 1,
        used: payment.session_request_id ? 1 : 0,
      },
      { onConflict: "payment_id", ignoreDuplicates: true },
    );
    if (creditErr) throw creditErr;
    const { data: credit, error: readErr } = await supabase
      .from("session_credits")
      .select("id")
      .eq("payment_id", payment.id)
      .single();
    if (readErr) throw readErr;
    creditId = credit.id;
  }

  // Older guest links (no student account): the admin books by hand.
  if (!payment.session_request_id) return;

  // Mark paid; admin-made bookings with a tutor are confirmed right below,
  // site bookings once an admin approves them in SalesHub.
  // The 0012 update guard sets payment_state = 'paid' on this transition.
  const { data: updated, error: srErr } = await supabase
    .from("session_requests")
    .update({ status: "paid_awaiting_assignment", credit_id: creditId })
    .eq("id", payment.session_request_id)
    .eq("status", "pending_payment")
    .select("id");
  if (srErr) throw srErr;
  if (updated?.length) {
    console.log("Session request marked paid:", payment.session_request_id);
    // Admin-made booking with a tutor: Zoom link + WhatsApp right away (site
    // bookings wait for admin approval in SalesHub). A failure here is retried
    // by the 5-minute sweep in send-session-reminders, never by Kashier.
    try {
      const { data: sr } = await supabase
        .from("session_requests")
        .select("teacher_id, auto_confirm, preferred_date, subject")
        .eq("id", payment.session_request_id)
        .single();
      // Paid after the booked day passed: an admin must pick a new time.
      if (sr?.preferred_date && sr.preferred_date < cairoToday()) {
        await alertAdmins(
          "حصة اتدفعت بعد ميعادها",
          `${payment.customer_name ?? "طالب"} دفع حصة${sr.subject ? ` ${sr.subject}` : ""} ميعادها كان ${sr.preferred_date}. حدد معاه ميعاد جديد من SalesHub.`,
        );
        return;
      }
      if (sr?.teacher_id && sr.auto_confirm)
        await confirmSession(supabase, payment.session_request_id, null);
    } catch (e) {
      console.error(
        "auto-confirm after payment failed:",
        e instanceof Error ? e.message : String(e),
      );
    }
  } else {
    console.log(
      "Session request no longer pending_payment (retry or cancelled):",
      payment.session_request_id,
    );
    // Already settled (a retry) or gone (e.g. cancelled before paying): the
    // credit counts exactly the sessions that really draw from it.
    if (creditId) await recountCredit(creditId);
    const { data: sr } = await supabase
      .from("session_requests")
      .select("status")
      .eq("id", payment.session_request_id)
      .maybeSingle();
    if (!sr || sr.status === "cancelled") {
      const first = await alertOnce(
        payment.id,
        "دفعة لحجز ملغي اتحولت لرصيد",
        `${payment.customer_name ?? "طالب"} دفع ${payment.amount} ج.م لحجز ملغي (الطلب ${payment.id}). الفلوس بقت رصيد حصة في حسابه؛ احجزله بيه أو اعمل استرداد.`,
      );
      if (first)
        await notifyUser(
          payment.student_id,
          "payment_credit",
          "دفعتك اتحولت لرصيد",
          "الحجز اللي دفعته كان اتلغى، فالمبلغ اتحول لرصيد حصة تقدر تحجز بيه في أي وقت.",
        );
      return;
    }
    const { data: paidRows } = await supabase
      .from("payments")
      .select("id")
      .eq("session_request_id", payment.session_request_id)
      .eq("status", "paid");
    if ((paidRows?.length ?? 0) > 1)
      await alertOnce(
        payment.id,
        "دفعة مكررة لنفس الحجز",
        `${payment.customer_name ?? "طالب"} دفع الحجز نفسه أكتر من مرة (الطلب ${payment.id}، ${payment.amount} ج.م). الدفعة الزيادة بقت رصيد حصة؛ استخدمه أو اعمل استرداد.`,
      );
  }
}

/** used = sessions booked from the credit, minus cancellations returned as credit. */
async function recountCredit(creditId: string) {
  const { data: rows, error } = await supabase
    .from("session_requests")
    .select("status, refund_status")
    .eq("credit_id", creditId);
  if (error) throw error;
  const used = (rows ?? []).filter(
    (r) => !(r.status === "cancelled" && r.refund_status === "credit_issued"),
  ).length;
  const { error: upErr } = await supabase
    .from("session_credits")
    .update({ used })
    .eq("id", creditId);
  if (upErr) throw upErr;
}

/** In-app notification to every admin; failures never block settlement. */
async function notifyAdmins(payment: {
  purpose: string;
  amount: number | string;
  quantity: number | null;
  item_description: string | null;
  student_id: string | null;
  customer_name: string | null;
}) {
  const { data: admins } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");
  if (!admins?.length) return;
  const what =
    payment.purpose === "igcse_course"
      ? "كورس IGCSE"
      : payment.purpose === "course"
        ? payment.student_id
          ? "كورس مسجّل"
          : "كورس مسجّل (فعّل الاشتراك يدويًا)"
        : payment.purpose === "custom"
          ? (payment.item_description ?? "دفعة مخصصة")
          : (payment.quantity ?? 1) > 1
            ? `${payment.quantity} حصص خاصة`
            : "حصة خاصة";
  const { error } = await supabase.from("notifications").insert(
    admins.map((a) => ({
      user_id: a.user_id,
      type: "payment_received",
      title: "تم استلام دفعة جديدة",
      body: `${what} — ${payment.amount} ج.م${payment.customer_name ? ` — ${payment.customer_name}` : ""}`,
    })),
  );
  if (error) console.error("admin payment notification failed:", error.message);
}

/**
 * Refunds/voids made in the Kashier dashboard. Each provider refund is
 * recorded once; a full refund takes back what the payment bought.
 */
async function handleRefund(
  data: KashierWebhookData,
  env: string,
  kind: string,
) {
  if (!isSuccess(data)) return;
  const paymentId = data.merchantOrderId;
  if (!paymentId || !UUID_RE.test(paymentId)) return;

  const { data: payment, error } = await supabase
    .from("payments")
    .select(
      "id, purpose, session_request_id, student_id, customer_name, amount, environment, status",
    )
    .eq("id", paymentId)
    .maybeSingle();
  if (error) throw error;
  if (!payment || payment.environment !== env) {
    await alertAdmins(
      "استرداد من Kashier لطلب مش معروف",
      `Kashier بلّغ بـ ${kind} للطلب ${paymentId} ومش لاقيين الدفعة دي عندنا.`,
    );
    return;
  }

  const paid = Number(payment.amount);
  const raw = Number(data.refundedAmount ?? data.amount);
  const amount = kind === "void" || !(raw > 0) ? paid : Math.min(raw, paid);
  const txId = String(
    data.transactionId ??
      data.kashierOrderId ??
      `${kind}:${paymentId}:${amount}`,
  );

  const { data: inserted, error: insErr } = await supabase
    .from("payment_refunds")
    .upsert(
      {
        payment_id: payment.id,
        provider_transaction_id: txId,
        amount,
        event: data,
      },
      { onConflict: "provider_transaction_id", ignoreDuplicates: true },
    )
    .select("id");
  if (insErr) throw insErr;
  if (!inserted?.length) return; // redelivered event

  const { data: all, error: sumErr } = await supabase
    .from("payment_refunds")
    .select("amount")
    .eq("payment_id", payment.id);
  if (sumErr) throw sumErr;
  const refunded = (all ?? []).reduce((t, r) => t + Number(r.amount), 0);
  const full = refunded >= paid - 0.005;
  const { error: upErr } = await supabase
    .from("payments")
    .update({
      refunded_amount: Math.min(refunded, paid),
      refunded_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", payment.id);
  if (upErr) throw upErr;

  const who = payment.customer_name ?? "طالب";
  let note = full
    ? "استرداد كامل."
    : `استرداد جزئي (${refunded} من ${paid} ج.م) — الخدمة ما اتلغتش، راجعها يدوي.`;
  if (full && payment.purpose === "session") {
    const { data: credit } = await supabase
      .from("session_credits")
      .select("id, total, used")
      .eq("payment_id", payment.id)
      .maybeSingle();
    if (credit) {
      const { error: cErr } = await supabase
        .from("session_credits")
        .update({ used: credit.total })
        .eq("id", credit.id);
      if (cErr) throw cErr;
      const { data: booked } = await supabase
        .from("session_requests")
        .select("id")
        .eq("credit_id", credit.id)
        .neq("status", "cancelled");
      note += booked?.length
        ? ` الرصيد اتقفل، بس فيه ${booked.length} حصة محجوزة منه لسه قائمة — ألغيها من SalesHub لو مش هتتعمل.`
        : " رصيد الحصص اللي منه اتقفل.";
    }
  } else if (full && payment.purpose === "igcse_course") {
    const { error: eErr } = await supabase
      .from("igcse_enrollments")
      .update({ status: "cancelled" })
      .eq("payment_id", payment.id);
    if (eErr) throw eErr;
    note += " اشتراك كورس IGCSE اتلغى.";
  } else if (full) {
    note += " راجع الخدمة المرتبطة يدوي.";
  }

  await alertAdmins(
    "استرداد من Kashier",
    `${who} — ${amount} ج.م (الطلب ${payment.id}). ${note}`,
  );
  await notifyUser(
    payment.student_id,
    "payment_refunded",
    "تم استرداد مبلغ",
    `اتعملك استرداد ${amount} ج.م. ممكن ياخد كام يوم لحد ما يظهر في حسابك.`,
  );
}
