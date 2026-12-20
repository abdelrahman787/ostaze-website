// Trusted server-side prices. MUST stay in sync with src/lib/pricing.ts.
// Every private session = 125 SAR, always charged in EGP.
const SESSION_PRICE_SAR = 125;
export const SAR_TO_EGP = 12.95;

export const SESSION_AMOUNT_EGP = (
  Math.round(SESSION_PRICE_SAR * SAR_TO_EGP * 100) / 100
).toFixed(2);

/** IGCSE courses are priced in EGP in igcse_courses.price_egp. */
export function egpAmount(value: number | string): string {
  return (Math.round(Number(value) * 100) / 100).toFixed(2);
}

/** Recorded courses are priced in SAR in courses.price. */
export function sarToEgpAmount(sar: number | string): string {
  return egpAmount(Number(sar) * SAR_TO_EGP);
}
