import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { confirmSession } from "../_shared/sessionConfirm.ts";
import { hasAal2, MFA_REQUIRED_MESSAGE } from "../_shared/mfa.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) throw new Error("Unauthorized");

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data: caller, error: callerError } = await admin.auth.getUser(
      authHeader.slice(7),
    );
    if (callerError || !caller.user) throw new Error("Unauthorized");
    const { data: role } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Only admins can confirm session requests.");
    if (!hasAal2(req.headers.get("Authorization")))
      throw new Error(MFA_REQUIRED_MESSAGE);

    const { request_id } = (await req.json()) as { request_id?: string };
    if (!request_id) throw new Error("request_id is required.");

    const result = await confirmSession(admin, request_id, caller.user.id);
    return new Response(JSON.stringify({ success: true, ...result }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("confirm-session-request error:", message);
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
