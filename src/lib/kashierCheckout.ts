import { supabase } from "@/integrations/supabase/client";

/** What the student pays for; the server always decides the amount. */
export type CheckoutTarget =
  { sessionRequestId: string } | { igcseCourseId: string };

/**
 * Creates a Kashier payment session and redirects to Kashier's hosted page.
 * Resolves false if the session couldn't be created.
 */
export async function startKashierCheckout(
  target: CheckoutTarget,
  lang: string,
  returnUrl?: string,
): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke("create-checkout", {
    body: {
      ...target,
      lang: lang === "en" ? "en" : "ar",
      returnUrl: returnUrl || `${window.location.origin}/checkout/return`,
    },
  });
  if (error || typeof data?.url !== "string") return false;
  window.location.assign(data.url);
  return true;
}
