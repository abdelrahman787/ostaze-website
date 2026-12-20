import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { createPaymentSession, resolveKashierEnv } from "../_shared/kashier.ts";
import { checkRateLimit } from "../_shared/security.ts";
import { egpAmount, SESSION_AMOUNT_EGP } from "../_shared/pricing.ts";

const ALLOWED_ORIGINS = new Set([
  "https://ostaze.com",
  "https://www.ostaze.com",
  "https://test.ostaze.com",
  "http://localhost:8080",
]);
const RETURN_PATH = "/checkout/return";

// Exactly one target: a private-session request or an IGCSE course.
const BodySchema = z
  .object({
    sessionRequestId: z.string().uuid().optional(),
    igcseCourseId: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(80)
      .optional(),
    lang: z.enum(["ar", "en"]).optional().nullable(),
    returnUrl: z.string().url().max(500).optional().nullable(),
  })
  .strict()
  .refine((b) => !!b.sessionRequestId !== !!b.igcseCourseId, {
    message: "Provide sessionRequestId or igcseCourseId",
  });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/** Returns the allowed origin to send the student back to, or null. */
function resolveReturnOrigin(
  candidate: string | null | undefined,
  origin: string | null,
): string | null {
  if (candidate) {
    try {
      const url = new URL(candidate);
      return ALLOWED_ORIGINS.has(url.origin) && url.pathname === RETURN_PATH
        ? url.origin
        : null;
    } catch {
      return null;
    }
  }
  return origin && ALLOWED_ORIGINS.has(origin) ? origin : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // 1. Authenticate
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer "))
    return json({ error: "Unauthorized" }, 401);
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    {
      global: { headers: { Authorization: authHeader } },
    },
  );
  const { data: userData, error: userErr } = await userClient.auth.getUser(
    authHeader.slice(7),
  );
  const user = userData?.user;
  if (userErr || !user) return json({ error: "Unauthorized" }, 401);

  // 2. Validate body
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success)
    return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const { sessionRequestId, igcseCourseId, lang, returnUrl } = parsed.data;

  const returnOrigin = resolveReturnOrigin(
    returnUrl,
    req.headers.get("origin"),
  );
  if (!returnOrigin) return json({ error: "Return URL not allowed" }, 400);

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // 3. Rate limit: 5 sessions per user per 10 minutes
    const allowed = await checkRateLimit(
      admin,
      "create-checkout",
      user.id,
      5,
      600,
    );
    if (!allowed)
      return json({ error: "Too many requests, try again later" }, 429);

    // 4. Resolve what is being paid for; the amount always comes from the server.
    let target: {
      purpose: "session" | "igcse_course";
      session_request_id: string | null;
      igcse_course_id: string | null;
    };
    let amount: string;
    let description: string;
    if (sessionRequestId) {
      // The request must be the caller's and still awaiting payment
      const { data: request } = await admin
        .from("session_requests")
        .select("id, student_id, status, payment_state, subject")
        .eq("id", sessionRequestId)
        .maybeSingle();
      if (
        !request ||
        request.student_id !== user.id ||
        request.status !== "pending_payment" ||
        request.payment_state !== "unpaid"
      ) {
        return json({ error: "Session request is not awaiting payment" }, 409);
      }
      // Never charge twice for one booking (e.g. paid while settlement lagged).
      const { data: paid } = await admin
        .from("payments")
        .select("id")
        .eq("session_request_id", request.id)
        .eq("status", "paid")
        .limit(1);
      if (paid?.length)
        return json({ error: "This booking is already paid" }, 409);
      target = {
        purpose: "session",
        session_request_id: request.id,
        igcse_course_id: null,
      };
      amount = SESSION_AMOUNT_EGP;
      description = `Tutoring Session${request.subject ? ` - ${request.subject}` : ""}`;
    } else {
      const { data: course } = await admin
        .from("igcse_courses")
        .select("id, title, price_egp, is_published")
        .eq("id", igcseCourseId!)
        .maybeSingle();
      if (!course?.is_published || !(Number(course.price_egp) > 0))
        return json({ error: "Course is not available for purchase" }, 409);
      const { data: enrolled } = await admin
        .from("igcse_enrollments")
        .select("id")
        .eq("igcse_course_id", course.id)
        .eq("student_id", user.id)
        .eq("status", "active")
        .maybeSingle();
      if (enrolled) return json({ error: "Already enrolled" }, 409);
      target = {
        purpose: "igcse_course",
        session_request_id: null,
        igcse_course_id: course.id,
      };
      amount = egpAmount(course.price_egp);
      description = `IGCSE - ${course.title}`;
    }

    // 5. Record the attempt; its id is the order id Kashier echoes back
    const env = resolveKashierEnv();
    const { data: payment, error: paymentErr } = await admin
      .from("payments")
      .insert({
        ...target,
        student_id: user.id,
        environment: env,
        amount,
        currency: "EGP",
      })
      .select("id")
      .single();
    if (paymentErr || !payment) throw paymentErr ?? new Error("insert failed");

    const session = await createPaymentSession({
      env,
      orderId: payment.id,
      amount,
      currency: "EGP",
      merchantRedirect: `${returnOrigin}${RETURN_PATH}?payment=${payment.id}`,
      serverWebhook: `${Deno.env.get("SUPABASE_URL")}/functions/v1/payments-webhook`,
      description: description.slice(0, 200),
      customerEmail: user.email,
      customerReference: user.id,
      display: lang === "en" ? "en" : "ar",
    });

    await admin
      .from("payments")
      .update({
        provider_session_id: session.id,
        payment_url: session.url,
        updated_at: new Date().toISOString(),
      })
      .eq("id", payment.id);

    return json({ url: session.url, paymentId: payment.id, mode: env });
  } catch (error: unknown) {
    console.error(
      "Checkout error:",
      error instanceof Error ? error.message : String(error),
    );
    return json({ error: "Failed to create checkout session" }, 500);
  }
});
