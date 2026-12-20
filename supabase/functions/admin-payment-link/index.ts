// Admin-made Kashier payment links for anything agreed over WhatsApp: session
// packages, IGCSE courses, recorded courses, or a custom item at an admin-set amount.
// Every link belongs to a registered student (name, WhatsApp and email come from
// their account) so payments, invoices and tutor earnings stay linked. Kashier's
// hosted page needs no login; the signed payments-webhook settles the payment.
// The amount is always server-side.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { createPaymentSession, resolveKashierEnv } from "../_shared/kashier.ts";
import { hasAal2, MFA_REQUIRED_MESSAGE } from "../_shared/mfa.ts";
import {
  egpAmount,
  SESSION_AMOUNT_EGP,
  sarToEgpAmount,
} from "../_shared/pricing.ts";
import { sendWapilotText } from "../_shared/wapilot.ts";

const BodySchema = z
  .object({
    kind: z.enum(["session", "igcse_course", "course", "custom"]),
    // Number of private sessions (hours) paid in one link.
    quantity: z.number().int().min(1).max(50).default(1),
    courseId: z.string().uuid().optional(),
    itemDescription: z.string().trim().min(2).max(200).optional(),
    customAmount: z.number().min(1).max(500000).optional(),
    // Link for an existing site booking that was left unpaid.
    sessionRequestId: z.string().uuid().optional(),
    igcseCourseId: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(80)
      .optional(),
    // The registered student paying (not needed with sessionRequestId).
    studentId: z.string().uuid().optional(),
    // WhatsApp number for this link when the profile has none or another is wanted.
    customerPhone: z.string().trim().max(30).optional(),
    // Optional first session booked with the link (session links only).
    teacherId: z.string().uuid().optional(),
    subject: z.string().trim().min(1).max(200).optional(),
    preferredDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    preferredTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    note: z.string().trim().max(500).optional(),
    expiresHours: z.number().int().min(1).max(168).default(48),
    sendWhatsapp: z.boolean().default(false),
  })
  .strict()
  .refine((b) => !!b.studentId !== !!b.sessionRequestId, {
    message: "Choose a registered student",
  })
  .refine((b) => b.kind !== "igcse_course" || !!b.igcseCourseId, {
    message: "igcseCourseId is required for IGCSE links",
  })
  .refine((b) => b.kind === "session" || !b.sessionRequestId, {
    message: "Only session links can target a session request",
  })
  .refine((b) => !b.sessionRequestId || b.quantity === 1, {
    message: "A site booking is paid as a single session",
  })
  .refine((b) => b.kind === "session" || b.quantity === 1, {
    message: "Quantity applies to session links only",
  })
  .refine((b) => !b.preferredDate === !b.preferredTime, {
    message: "A session needs both a date and a time",
  })
  .refine(
    (b) =>
      b.kind === "session" ||
      (!b.teacherId && !b.subject && !b.preferredDate && !b.preferredTime),
    { message: "Tutor, subject and time apply to session links only" },
  )
  .refine(
    (b) =>
      !b.sessionRequestId || (!b.teacherId && !b.subject && !b.preferredDate),
    { message: "A site booking already has its tutor and time" },
  )
  .refine((b) => b.kind !== "course" || !!b.courseId, {
    message: "courseId is required for course links",
  })
  .refine(
    (b) => b.kind !== "custom" || (!!b.itemDescription && !!b.customAmount),
    { message: "A description and amount are required for custom links" },
  );

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/** Digits only, international format without "+". */
function normalizePhone(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/[^0-9]/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer "))
    return json({ error: "Unauthorized" }, 401);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: caller, error: callerError } = await admin.auth.getUser(
    authHeader.slice(7),
  );
  if (callerError || !caller.user) return json({ error: "Unauthorized" }, 401);
  const { data: role } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", caller.user.id)
    .eq("role", "admin")
    .maybeSingle();
  if (!role) return json({ error: "Forbidden" }, 403);
  if (!hasAal2(authHeader)) return json({ error: MFA_REQUIRED_MESSAGE }, 403);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success)
    return json(
      {
        error: parsed.error.flatten().formErrors.join(", ") || "Invalid input",
      },
      400,
    );
  const body = parsed.data;

  try {
    let studentId = body.studentId ?? null;
    let sessionRequestId: string | null = null;
    type ReusableLink = {
      id: string;
      payment_url: string;
      expires_at: string;
      amount: number | string;
    };
    let reusable = null as ReusableLink | null;

    if (body.sessionRequestId) {
      const { data: request } = await admin
        .from("session_requests")
        .select("id, student_id, status, payment_state")
        .eq("id", body.sessionRequestId)
        .maybeSingle();
      if (
        !request ||
        request.status !== "pending_payment" ||
        request.payment_state !== "unpaid"
      )
        return json({ error: "Session request is not awaiting payment" }, 409);
      sessionRequestId = request.id;
      studentId = request.student_id;

      // One payment per booking: never a second charge, and reuse a live link.
      const { data: existing } = await admin
        .from("payments")
        .select("id, status, payment_url, expires_at, amount")
        .eq("session_request_id", request.id)
        .in("status", ["created", "paid"])
        .order("created_at", { ascending: false });
      if (existing?.some((p) => p.status === "paid"))
        return json({ error: "This booking is already paid" }, 409);
      const live = existing?.find(
        (p) =>
          p.payment_url &&
          p.expires_at &&
          new Date(p.expires_at).getTime() > Date.now() + 5 * 60 * 1000,
      );
      if (live) reusable = live as ReusableLink;
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("full_name, phone, account_type")
      .eq("user_id", studentId!)
      .maybeSingle();
    if (!profile || profile.account_type !== "student")
      return json({ error: "Student account not found" }, 400);
    const { data: authUser } = await admin.auth.admin.getUserById(studentId!);
    const customerName = profile.full_name?.trim() || null;
    const customerEmail = authUser?.user?.email ?? null;
    const customerPhone =
      normalizePhone(body.customerPhone) ?? normalizePhone(profile.phone);
    if (body.sendWhatsapp && !customerPhone)
      return json(
        { error: "This student has no WhatsApp number; add one first" },
        400,
      );
    // A number given for a student without one becomes their profile phone, so
    // confirmations and session reminders reach them too.
    if (customerPhone && !normalizePhone(profile.phone))
      await admin
        .from("profiles")
        .update({ phone: customerPhone })
        .eq("user_id", studentId!);

    let amount = egpAmount(Number(SESSION_AMOUNT_EGP) * body.quantity);
    let description =
      body.quantity > 1
        ? `Tutoring Sessions x${body.quantity}`
        : "Tutoring Session";
    // What the WhatsApp message says the customer is paying for.
    let itemLabel =
      body.quantity > 1 ? `باقة ${body.quantity} حصص خاصة` : "حجز حصتك الخاصة";
    if (body.kind === "igcse_course") {
      const { data: course } = await admin
        .from("igcse_courses")
        .select("id, title, title_ar, price_egp, is_published")
        .eq("id", body.igcseCourseId!)
        .maybeSingle();
      if (!course?.is_published || !(Number(course.price_egp) > 0))
        return json({ error: "Course is not available for purchase" }, 409);
      amount = egpAmount(course.price_egp);
      description = `IGCSE - ${course.title}`;
      itemLabel = `الاشتراك في كورس ${course.title_ar || course.title}`;
    } else if (body.kind === "course") {
      const { data: course } = await admin
        .from("courses")
        .select("id, title, price, is_published")
        .eq("id", body.courseId!)
        .maybeSingle();
      if (!course?.is_published || !(Number(course.price) > 0))
        return json({ error: "Course is not available for purchase" }, 409);
      amount = sarToEgpAmount(course.price);
      description = `Course - ${course.title}`;
      itemLabel = `الاشتراك في كورس ${course.title}`;
    } else if (body.kind === "custom") {
      amount = egpAmount(body.customAmount!);
      description = body.itemDescription!;
      itemLabel = body.itemDescription!;
    }

    const env = resolveKashierEnv();
    let paymentId: string;
    let paymentUrl: string;
    let expiresAt: Date;
    if (reusable) {
      paymentId = reusable.id;
      paymentUrl = reusable.payment_url;
      expiresAt = new Date(reusable.expires_at);
      amount = egpAmount(reusable.amount);
    } else {
      // First session booked with the link: it waits for payment like a site
      // booking and is settled by the webhook, drawing one of the paid credits.
      if (body.kind === "session" && body.preferredDate && studentId) {
        if (body.teacherId) {
          const { data: tutor } = await admin
            .from("teacher_profiles")
            .select("user_id")
            .eq("user_id", body.teacherId)
            .maybeSingle();
          if (!tutor) return json({ error: "Unknown tutor" }, 400);
        }
        const { data: request, error: requestErr } = await admin
          .from("session_requests")
          .insert({
            student_id: studentId,
            teacher_id: body.teacherId ?? null,
            subject: body.subject ?? null,
            preferred_date: body.preferredDate,
            preferred_time: body.preferredTime,
            notes: body.note || null,
            status: "pending_payment",
            // Booked by an admin: confirms itself (Zoom + WhatsApp) once paid.
            auto_confirm: true,
          })
          .select("id")
          .single();
        if (requestErr || !request)
          throw requestErr ?? new Error("session request insert failed");
        sessionRequestId = request.id;
      }

      expiresAt = new Date(Date.now() + body.expiresHours * 3600 * 1000);
      const { data: payment, error: paymentErr } = await admin
        .from("payments")
        .insert({
          purpose: body.kind,
          session_request_id: sessionRequestId,
          igcse_course_id:
            body.kind === "igcse_course" ? body.igcseCourseId : null,
          course_id: body.kind === "course" ? body.courseId : null,
          quantity: body.quantity,
          item_description:
            body.kind === "custom" ? body.itemDescription : null,
          student_id: studentId,
          customer_name:
            customerName && customerName.length >= 2 ? customerName : null,
          customer_phone: customerPhone,
          note: body.note || null,
          created_by: caller.user.id,
          environment: env,
          amount,
          currency: "EGP",
          expires_at: expiresAt.toISOString(),
        })
        .select("id")
        .single();
      if (paymentErr || !payment)
        throw paymentErr ?? new Error("insert failed");

      const siteUrl = (
        Deno.env.get("PUBLIC_SITE_URL") || "https://ostaze.com"
      ).replace(/\/$/, "");
      const session = await createPaymentSession({
        env,
        orderId: payment.id,
        amount,
        currency: "EGP",
        merchantRedirect: `${siteUrl}/checkout/return?payment=${payment.id}`,
        serverWebhook: `${Deno.env.get("SUPABASE_URL")}/functions/v1/payments-webhook`,
        description: description.slice(0, 200),
        customerReference: studentId ?? payment.id,
        customerEmail,
        display: "ar",
        expiresInMinutes: body.expiresHours * 60,
      });

      await admin
        .from("payments")
        .update({
          provider_session_id: session.id,
          payment_url: session.url,
          updated_at: new Date().toISOString(),
        })
        .eq("id", payment.id);
      paymentId = payment.id;
      paymentUrl = session.url;
    }

    let whatsappError: string | null = null;
    if (body.sendWhatsapp) {
      if (!customerPhone) {
        whatsappError = "No phone number for this customer.";
      } else {
        try {
          await sendWapilotText(
            customerPhone,
            [
              `مرحبًا ${customerName ?? ""}`.trim(),
              `رابط الدفع مقابل ${itemLabel} من أستاذي:`,
              `المبلغ: ${amount} جنيه مصري`,
              paymentUrl,
              `الرابط صالح حتى ${expiresAt.toLocaleString("ar-EG", { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" })}.`,
            ].join("\n"),
          );
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          console.error("payment link WhatsApp failed:", message);
          whatsappError = message.includes("INSTANCE_NOT_FOUND")
            ? "WAPilot: Instance ID غلط (راجع WAPILOT_INSTANCE_ID في Supabase Secrets)"
            : message.slice(0, 200);
        }
      }
    }

    return json({
      url: paymentUrl,
      paymentId,
      reused: !!reusable,
      amount,
      currency: "EGP",
      expiresAt: expiresAt.toISOString(),
      mode: env,
      studentId,
      sessionRequestId,
      whatsappError,
    });
  } catch (e) {
    console.error(
      "admin-payment-link error:",
      e instanceof Error ? e.message : String(e),
    );
    return json({ error: "Failed to create payment link" }, 500);
  }
});
