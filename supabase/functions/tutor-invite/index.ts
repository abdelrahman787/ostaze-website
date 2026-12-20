import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import {
  checkRateLimit,
  sha256Hex,
  timingSafeEqual,
} from "../_shared/security.ts";
import type { TutorInvite } from "../_shared/tutorInvite.ts";

// Approved tutors open the WhatsApp activation link, choose a password here and
// are signed in by the page. "check" only validates the link; "activate" sets
// the password and burns the token.
const BodySchema = z
  .object({
    action: z.enum(["check", "activate"]),
    user_id: z.string().uuid(),
    token: z.string().min(20).max(100),
    password: z.string().min(8).max(72).optional(),
  })
  .strict();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_request" }, 400);
  const { action, user_id, token, password } = parsed.data;

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    if (!(await checkRateLimit(admin, "tutor-invite", user_id, 10, 600)))
      return json({ error: "rate_limited" }, 429);

    const { data, error } = await admin.auth.admin.getUserById(user_id);
    const user = data?.user;
    const invite = user?.app_metadata?.tutor_invite as TutorInvite | null;
    if (error || !user || !invite?.hash) return json({ error: "invalid" }, 400);
    if (!timingSafeEqual(await sha256Hex(token), invite.hash))
      return json({ error: "invalid" }, 400);
    if (Date.parse(invite.expires_at) < Date.now())
      return json({ error: "expired" }, 400);

    const name =
      (user.user_metadata?.full_name as string | undefined)?.trim() ?? "";
    if (action === "check") return json({ valid: true, name });

    if (!password) return json({ error: "weak_password" }, 400);
    const { error: upErr } = await admin.auth.admin.updateUserById(user_id, {
      password,
      app_metadata: { tutor_invite: null, must_change_password: false },
    });
    if (upErr) {
      console.error("tutor activation failed:", upErr.message);
      return json({ error: "weak_password" }, 400);
    }
    return json({ email: user.email });
  } catch (e) {
    console.error("tutor-invite error:", e instanceof Error ? e.message : e);
    return json({ error: "server_error" }, 500);
  }
});
