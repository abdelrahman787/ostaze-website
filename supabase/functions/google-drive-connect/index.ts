// Connects the admin's Google Drive (one Gmail account) for lecture recordings.
// POST (admin + MFA): start -> Google consent URL; status -> connection and the
// latest recordings; retry -> re-queue a failed recording.
// GET: Google's OAuth redirect; stores the refresh token and returns the admin
// to /admin (Supabase serves function HTML as plain text, so no page here).
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { hasAal2, MFA_REQUIRED_MESSAGE } from "../_shared/mfa.ts";
import { timingSafeEqual } from "../_shared/security.ts";
import {
  accountEmail,
  DRIVE_SCOPE,
  exchangeCode,
  getSecret,
  googleClient,
  rootFolder,
  SECRET_ACCOUNT,
  SECRET_REFRESH,
  setSecret,
} from "../_shared/googleDrive.ts";

const ALLOWED_ORIGINS = new Set([
  "https://ostaze.com",
  "https://www.ostaze.com",
  "https://test.ostaze.com",
  "http://localhost:8080",
]);
const STATE_TTL_MS = 15 * 60 * 1000;

const BodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), origin: z.string().url() }).strict(),
  z.object({ action: z.literal("status") }).strict(),
  z.object({ action: z.literal("retry"), id: z.string().uuid() }).strict(),
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const b64url = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromB64url = (s: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    ),
  );

async function sign(message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return b64url(String.fromCharCode(...new Uint8Array(sig)));
}

const redirectUri = () =>
  `${Deno.env.get("SUPABASE_URL")}/functions/v1/google-drive-connect`;

const admin = () =>
  createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

const back = (origin: string, result: string) =>
  new Response(null, {
    status: 302,
    headers: { Location: `${origin}/admin?drive=${encodeURIComponent(result)}` },
  });

async function handleCallback(url: URL) {
  const rawState = url.searchParams.get("state") ?? "";
  const [payload, sig] = rawState.split(".");
  let state: { u: string; e: number; o: string } | null = null;
  try {
    if (payload && sig && timingSafeEqual(sig, await sign(payload)))
      state = JSON.parse(fromB64url(payload));
  } catch {
    state = null;
  }
  if (!state || state.e < Date.now() || !ALLOWED_ORIGINS.has(state.o))
    return new Response("Invalid or expired request. Start again from the admin panel.", {
      status: 400,
    });
  if (url.searchParams.get("error")) return back(state.o, "denied");
  const code = url.searchParams.get("code");
  if (!code) return back(state.o, "error");

  const db = admin();
  const { data: role } = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", state.u)
    .eq("role", "admin")
    .maybeSingle();
  if (!role) return back(state.o, "error");

  try {
    const tokens = await exchangeCode(code, redirectUri());
    if (!tokens.refresh_token) return back(state.o, "no_refresh");
    const email = await accountEmail(tokens.access_token!);
    await setSecret(db, SECRET_REFRESH, tokens.refresh_token);
    await setSecret(db, SECRET_ACCOUNT, email);
    await rootFolder(db, tokens.access_token!);
    return back(state.o, "connected");
  } catch (e) {
    console.error("google-drive-connect callback:", e instanceof Error ? e.message : e);
    return back(state.o, "error");
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  const url = new URL(req.url);
  if (req.method === "GET") return await handleCallback(url);
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
  const db = admin();
  const { data: caller, error: callerError } = await db.auth.getUser(
    authHeader.slice(7),
  );
  if (callerError || !caller.user) return json({ error: "Unauthorized" }, 401);
  const { data: role } = await db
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
  if (!parsed.success) return json({ error: "Invalid input" }, 400);
  const body = parsed.data;

  try {
    if (body.action === "start") {
      const origin = new URL(body.origin).origin;
      if (!ALLOWED_ORIGINS.has(origin)) return json({ error: "Origin not allowed" }, 400);
      const { id } = googleClient();
      const payload = b64url(
        JSON.stringify({ u: caller.user.id, e: Date.now() + STATE_TTL_MS, o: origin }),
      );
      const state = `${payload}.${await sign(payload)}`;
      const consent = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      consent.search = new URLSearchParams({
        client_id: id,
        redirect_uri: redirectUri(),
        response_type: "code",
        scope: DRIVE_SCOPE,
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
        state,
      }).toString();
      return json({ url: consent.toString() });
    }

    if (body.action === "retry") {
      const { error } = await db
        .from("lecture_recordings")
        .update({ status: "pending", attempts: 0, last_error: null })
        .eq("id", body.id)
        .eq("status", "failed");
      if (error) throw error;
      return json({ ok: true });
    }

    const configured =
      !!Deno.env.get("GOOGLE_CLIENT_ID") && !!Deno.env.get("GOOGLE_CLIENT_SECRET");
    const connected = !!(await getSecret(db, SECRET_REFRESH));
    const email = await getSecret(db, SECRET_ACCOUNT);
    const webhookReady = !!Deno.env.get("ZOOM_WEBHOOK_SECRET_TOKEN");
    const { data: recent } = await db
      .from("lecture_recordings")
      .select("id, title, status, last_error, drive_url, file_size, uploaded_bytes, created_at")
      .order("created_at", { ascending: false })
      .limit(10);
    return json({ configured, connected, email, webhookReady, recent: recent ?? [] });
  } catch (e) {
    console.error("google-drive-connect:", e instanceof Error ? e.message : e);
    return json({ error: e instanceof Error ? e.message : "Error" }, 500);
  }
});
