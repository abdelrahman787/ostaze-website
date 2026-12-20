// Instant Zoom meeting (type 1) for admins/moderators, using the Zoom
// Server-to-Server OAuth secrets stored in Supabase (the web host holds none).
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { getZoomAccessToken } from "../_shared/zoom.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST")
    return json({ success: false, error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer "))
    return json({ success: false, error: "Unauthorized" }, 401);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: caller, error: callerError } = await admin.auth.getUser(
    authHeader.slice(7),
  );
  if (callerError || !caller.user)
    return json({ success: false, error: "Unauthorized" }, 401);
  const { data: role } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", caller.user.id)
    .in("role", ["admin", "moderator"])
    .limit(1)
    .maybeSingle();
  if (!role)
    return json(
      { success: false, error: "هذه الميزة متاحة للإدارة فقط." },
      403,
    );

  try {
    const token = await getZoomAccessToken();
    const res = await fetch("https://api.zoom.us/v2/users/me/meetings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        topic: "اجتماع فوري — أستاذي",
        type: 1,
        settings: {
          host_video: true,
          participant_video: true,
          join_before_host: true,
          waiting_room: false,
          mute_upon_entry: false,
          approval_type: 2,
          audio: "both",
          // Zoom Pro: record to the cloud from the start.
          auto_recording: "cloud",
        },
      }),
    });
    const raw = await res.text();
    if (!res.ok)
      throw new Error(`Zoom create meeting failed (${res.status}): ${raw}`);
    const meeting = JSON.parse(raw) as {
      id?: number;
      join_url?: string;
      start_url?: string;
      password?: string;
    };
    if (!meeting.join_url) throw new Error("Zoom returned no join_url");
    return json({
      success: true,
      meeting_id: meeting.id ?? null,
      host_link: meeting.start_url ?? null,
      guest_link: meeting.join_url,
      passcode: meeting.password ?? null,
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("zoom-instant-meeting error:", message);
    return json(
      {
        success: false,
        error: message.includes("Missing Zoom credentials")
          ? "إعدادات Zoom غير مكتملة في Supabase Secrets."
          : "تعذر إنشاء الاجتماع من Zoom. حاول مرة أخرى.",
      },
      502,
    );
  }
});
