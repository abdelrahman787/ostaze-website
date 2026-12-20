// Public gate for shared recorded lectures (/l/<slug>).
//   info   -> the lecture title only (shown on the locked form)
//   open   -> name, phone, email and the share's code; records the lead (also
//             on a wrong code) and only then returns that share's video link.
//             A single-use share binds to the first device that opens it.
//   resume -> a device that already opened this share gets the video again
//             without the form (stops working once the share is turned off).
// The browser sends a random device token it keeps; only its SHA-256 is stored.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import {
  checkRateLimit,
  sha256Hex,
  timingSafeEqual,
} from "../_shared/security.ts";

const slug = z.string().regex(/^[A-Za-z0-9]{10,32}$/);
const device = z.string().regex(/^[A-Za-z0-9_-]{32,64}$/);
const BodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("info"), slug }).strict(),
  z.object({ action: z.literal("resume"), slug, device }).strict(),
  z
    .object({
      action: z.literal("open"),
      slug,
      device,
      code: z
        .string()
        .trim()
        .regex(/^[0-9]{6}$/),
      name: z.string().trim().min(2).max(100),
      phone: z
        .string()
        .trim()
        .transform((v) => v.replace(/[^0-9]/g, ""))
        .refine((v) => v.length >= 8 && v.length <= 15),
      email: z.string().trim().toLowerCase().email().max(255),
    })
    .strict(),
]);

type Lecture = {
  id: string;
  title: string;
  description: string | null;
  video_url: string;
  is_active: boolean;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const lectureBody = (l: Lecture) => ({
  title: l.title,
  description: l.description,
  video_url: l.video_url,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const body = parsed.data;

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    const { data: share } = await admin
      .from("lecture_shares")
      .select(
        "id, code, label, single_use, bound_device_hash, is_active, lecture:shared_lectures(id, title, description, video_url, is_active)",
      )
      .eq("slug", body.slug)
      .maybeSingle();
    const lecture = share?.lecture as unknown as Lecture | null;
    if (!share?.is_active || !lecture?.is_active)
      return json({ error: "not_found" }, 404);

    if (body.action === "info") return json({ title: lecture.title });

    const deviceHash = await sha256Hex(body.device);

    if (body.action === "resume") {
      if (share.single_use && share.bound_device_hash !== deviceHash)
        return json({ error: "locked" }, 403);
      const { data: seen } = await admin
        .from("lecture_leads")
        .select("id")
        .eq("share_id", share.id)
        .eq("device_hash", deviceHash)
        .eq("result", "ok")
        .limit(1);
      if (!seen?.length) return json({ error: "locked" }, 403);
      return json(lectureBody(lecture));
    }

    // Guessing the 6-digit code: 10 tries per visitor per share every 10 minutes.
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const subject = await sha256Hex(`${ip}|${body.slug}`);
    if (!(await checkRateLimit(admin, "lecture-access", subject, 10, 600)))
      return json({ error: "rate_limited" }, 429);

    let result: "ok" | "wrong_code" | "taken" = timingSafeEqual(
      body.code,
      share.code,
    )
      ? "ok"
      : "wrong_code";

    if (result === "ok" && share.single_use) {
      if (!share.bound_device_hash) {
        // Only the first device wins when two open the link at once.
        const { data: bound } = await admin
          .from("lecture_shares")
          .update({
            bound_device_hash: deviceHash,
            bound_at: new Date().toISOString(),
          })
          .eq("id", share.id)
          .is("bound_device_hash", null)
          .select("bound_device_hash");
        if (!bound?.length) {
          const { data: now } = await admin
            .from("lecture_shares")
            .select("bound_device_hash")
            .eq("id", share.id)
            .single();
          if (now?.bound_device_hash !== deviceHash) result = "taken";
        }
      } else if (share.bound_device_hash !== deviceHash) result = "taken";
    }

    const { error: leadErr } = await admin.from("lecture_leads").insert({
      share_id: share.id,
      lecture_id: lecture.id,
      lecture_title: lecture.title,
      share_label: share.label,
      full_name: body.name,
      phone: body.phone,
      email: body.email,
      result,
      device_hash: deviceHash,
    });
    if (leadErr) throw leadErr;

    if (result === "wrong_code") return json({ error: "wrong_code" }, 400);
    if (result === "taken") return json({ error: "taken" }, 403);
    return json(lectureBody(lecture));
  } catch (e) {
    console.error("lecture-access error:", e instanceof Error ? e.message : e);
    return json({ error: "server_error" }, 500);
  }
});
