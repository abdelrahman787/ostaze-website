// Zoom event webhook (signed with the app's Secret Token): answers Zoom's URL
// validation and, on recording.completed, registers the MP4s of sessions we
// scheduled, then starts copying them to Google Drive in the background.
import { createClient } from "npm:@supabase/supabase-js@2";
import { timingSafeEqual } from "../_shared/security.ts";
import { processRecordings, registerRecording } from "../_shared/recordings.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

async function hmacHex(key: string, message: string) {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const secret = Deno.env.get("ZOOM_WEBHOOK_SECRET_TOKEN");
  if (!secret) {
    console.error("zoom-recording-webhook: ZOOM_WEBHOOK_SECRET_TOKEN missing");
    return json({ error: "Not configured" }, 500);
  }

  const body = await req.text();
  const timestamp = req.headers.get("x-zm-request-timestamp") ?? "";
  const signature = req.headers.get("x-zm-signature") ?? "";
  const expected = `v0=${await hmacHex(secret, `v0:${timestamp}:${body}`)}`;
  const fresh = Math.abs(Date.now() / 1000 - Number(timestamp)) < 300;
  if (!fresh || !timingSafeEqual(signature, expected))
    return json({ error: "Invalid signature" }, 401);

  let event: {
    event?: string;
    payload?: {
      plainToken?: string;
      download_token?: string;
      object?: { id: number | string; uuid: string; recording_files?: [] };
    };
  };
  try {
    event = JSON.parse(body);
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  if (event.event === "endpoint.url_validation" && event.payload?.plainToken) {
    const plainToken = event.payload.plainToken;
    return json({ plainToken, encryptedToken: await hmacHex(secret, plainToken) });
  }

  if (event.event !== "recording.completed" || !event.payload?.object)
    return json({ received: true });

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  try {
    const count = await registerRecording(
      admin,
      event.payload.object,
      event.payload.download_token,
    );
    console.log("recording.completed registered:", count);
    // Zoom wants an answer within 3 seconds; the copy runs after it, and the
    // 5-minute process-recordings job resumes anything this run doesn't finish.
    if (count && typeof EdgeRuntime !== "undefined")
      EdgeRuntime.waitUntil(
        processRecordings(admin, 120_000).catch((e) =>
          console.error("background upload error:", e instanceof Error ? e.message : e),
        ),
      );
    return json({ received: true });
  } catch (e) {
    console.error("zoom-recording-webhook error:", e instanceof Error ? e.message : e);
    return json({ error: "Processing error" }, 500);
  }
});
