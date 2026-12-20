// Kashier payment gateway helpers (server-side only).
// Docs: https://developers.kashier.io/docs/accept-payments/payment-sessions
//       https://developers.kashier.io/payment/webhook/

export type KashierEnv = "test" | "live";

const API_BASE: Record<KashierEnv, string> = {
  test: "https://test-api.kashier.io",
  live: "https://api.kashier.io",
};

/** Live requires an explicit KASHIER_MODE=live AND live keys; otherwise test. */
export function resolveKashierEnv(): KashierEnv {
  const live =
    Deno.env.get("KASHIER_MODE") === "live" &&
    !!Deno.env.get("KASHIER_LIVE_API_KEY") &&
    !!Deno.env.get("KASHIER_LIVE_SECRET_KEY");
  return live ? "live" : "test";
}

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

/** Payment API key: signs requests and verifies Kashier webhooks/redirects. */
export function getPaymentApiKey(env: KashierEnv): string {
  return requireEnv(
    env === "live" ? "KASHIER_LIVE_API_KEY" : "KASHIER_TEST_API_KEY",
  );
}

function getSecretKey(env: KashierEnv): string {
  return requireEnv(
    env === "live" ? "KASHIER_LIVE_SECRET_KEY" : "KASHIER_TEST_SECRET_KEY",
  );
}

export interface CreateSessionInput {
  env: KashierEnv;
  /** Our payments.id; comes back as merchantOrderId on the webhook. */
  orderId: string;
  /** Major units, e.g. "1618.75". */
  amount: string;
  currency: "EGP";
  merchantRedirect: string;
  serverWebhook: string;
  description: string;
  customerEmail?: string | null;
  customerReference: string;
  display: "ar" | "en";
  /** How long the hosted page accepts payment (default 60 minutes). */
  expiresInMinutes?: number;
}

export interface KashierSession {
  id: string;
  url: string;
}

export async function createPaymentSession(
  input: CreateSessionInput,
): Promise<KashierSession> {
  const res = await fetch(`${API_BASE[input.env]}/v3/payment/sessions`, {
    method: "POST",
    headers: {
      Authorization: getSecretKey(input.env),
      "api-key": getPaymentApiKey(input.env),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      merchantId: requireEnv("KASHIER_MERCHANT_ID"),
      order: input.orderId,
      amount: input.amount,
      currency: input.currency,
      paymentType: "credit",
      type: "one-time",
      expireAt: new Date(
        Date.now() + (input.expiresInMinutes ?? 60) * 60 * 1000,
      ).toISOString(),
      maxFailureAttempts: 3,
      merchantRedirect: input.merchantRedirect,
      serverWebhook: input.serverWebhook,
      failureRedirect: true,
      display: input.display,
      description: input.description,
      manualCapture: false,
      saveCard: "none",
      interactionSource: "ECOMMERCE",
      enable3DS: true,
      customer: {
        reference: input.customerReference,
        ...(input.customerEmail && { email: input.customerEmail }),
      },
    }),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `Kashier session request failed (${res.status}): ${text.slice(0, 300)}`,
    );
  }
  const body = JSON.parse(text) as {
    _id?: string;
    sessionUrl?: string;
    data?: { _id?: string; sessionUrl?: string };
  };
  const id = body._id ?? body.data?._id;
  const url = body.sessionUrl ?? body.data?.sessionUrl;
  if (!id || !url) throw new Error("Kashier session response missing id/url");
  return { id, url };
}

// Same encoding as the `query-string` package Kashier's reference sample uses
// (strict RFC 3986): encodeURIComponent leaves !'()* unescaped and breaks the HMAC.
function strictEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** queryString.stringify(pick(data, sortedKeys)) as in Kashier's webhook sample. */
export function buildSignaturePayload(
  data: Record<string, unknown>,
  keys: string[],
): string {
  const parts: string[] = [];
  for (const key of [...keys].sort()) {
    const value = data[key];
    if (value === undefined) continue;
    if (value === null) {
      parts.push(strictEncode(key));
    } else if (Array.isArray(value)) {
      for (const item of value)
        parts.push(`${strictEncode(key)}=${strictEncode(String(item))}`);
    } else {
      parts.push(`${strictEncode(key)}=${strictEncode(String(value))}`);
    }
  }
  return parts.join("&");
}

async function hmacSha256Hex(key: string, message: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(message),
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface KashierWebhookData {
  merchantOrderId?: string;
  kashierOrderId?: string;
  orderReference?: string;
  transactionId?: string;
  status?: string;
  method?: string;
  amount?: number | string;
  currency?: string;
  signatureKeys?: string[];
  [key: string]: unknown;
}

export interface KashierWebhookEvent {
  event?: string;
  data: KashierWebhookData;
}

/** Verifies x-kashier-signature (HMAC-SHA256 with the Payment API key). */
export async function verifyWebhook(
  req: Request,
  env: KashierEnv,
): Promise<KashierWebhookEvent> {
  const signature = req.headers.get("x-kashier-signature")?.toLowerCase();
  const body = await req.text();
  if (!signature || !body) throw new Error("Missing signature or body");

  const event = JSON.parse(body) as KashierWebhookEvent;
  const keys = event?.data?.signatureKeys;
  if (!Array.isArray(keys) || keys.length === 0)
    throw new Error("Missing signatureKeys");

  const expected = await hmacSha256Hex(
    getPaymentApiKey(env),
    buildSignaturePayload(event.data, keys),
  );
  if (!timingSafeEqual(expected, signature))
    throw new Error("Invalid webhook signature");
  return event;
}
