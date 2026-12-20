/**
 * Resolve a teacher's display name for the active language. Names show
 * exactly as entered (never transliterated); when the active language's
 * name is missing, the other one is shown as written.
 */
export const resolveDisplayName = (
  lang: "ar" | "en",
  arName: string | null | undefined,
  enName: string | null | undefined,
  fallback: string,
): string => {
  if (lang === "en") return enName || arName || fallback;
  return arName || enName || fallback;
};
