/**
 * The message an edge function sent with a non-2xx reply ({ error }), instead
 * of supabase-js's generic "Edge Function returned a non-2xx status code".
 */
export async function functionErrorMessage(error: unknown): Promise<string> {
  const fallback =
    error instanceof Error ? error.message : String(error ?? "Request failed");
  const ctx = (error as { context?: Response } | null)?.context;
  if (!ctx || typeof ctx.json !== "function") return fallback;
  try {
    const body = (await ctx.json()) as { error?: unknown };
    return typeof body?.error === "string" && body.error
      ? body.error
      : fallback;
  } catch {
    return fallback;
  }
}
