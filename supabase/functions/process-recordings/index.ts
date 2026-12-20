// Every 5 minutes (pg_cron, same cron secret as the reminders): continues and
// retries copying Zoom recordings to Google Drive.
import { createClient } from "npm:@supabase/supabase-js@2";
import { timingSafeEqual } from "../_shared/security.ts";
import { processRecordings } from "../_shared/recordings.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const provided = req.headers.get("x-cron-secret") ?? "";
  const { data: secretRow } = await admin
    .from("internal_secrets")
    .select("value")
    .eq("name", "session_reminders_cron")
    .maybeSingle();
  if (!secretRow?.value || !provided || !timingSafeEqual(provided, secretRow.value))
    return json({ error: "Unauthorized" }, 401);

  // Nothing to do (the usual case): answer without touching Google or Zoom.
  const { count } = await admin
    .from("lecture_recordings")
    .select("id", { count: "exact", head: true })
    .in("status", ["pending", "uploading"]);
  if (!count) return json({ success: true, idle: true });

  try {
    const summary = await processRecordings(admin, 110_000);
    return json({ success: true, ...summary });
  } catch (e) {
    console.error("process-recordings error:", e instanceof Error ? e.message : e);
    return json({ success: false }, 500);
  }
});
