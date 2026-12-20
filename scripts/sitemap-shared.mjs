import { readFileSync } from "node:fs";

export const BASE_URL = "https://ostaze.com";
// Read from the environment (.env or the shell), same values the app build uses.
function readEnv(name) {
  if (process.env[name]) return process.env[name];
  try {
    const line = readFileSync(".env", "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    return line
      ?.slice(name.length + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  } catch {
    return undefined;
  }
}
export const SUPABASE_URL = readEnv("VITE_SUPABASE_URL");
export const SUPABASE_ANON = readEnv("VITE_SUPABASE_PUBLISHABLE_KEY");

// Routes that must never appear in the sitemap (auth, private, noindex).
export const BLOCKED_PREFIXES = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/dashboard",
  "/admin",
  "/checkout",
  "/lectures",
  "/my-bookings",
  "/my-courses",
  "/zoom-test",
  "/teacher/onboarding",
];

/** Throws on failure so callers can decide how to handle offline builds. */
export async function fetchRows(path) {
  if (!SUPABASE_URL || !SUPABASE_ANON)
    throw new Error(
      "VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY must be set (see .env.example)",
    );
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SUPABASE_ANON,
      Authorization: `Bearer ${SUPABASE_ANON}`,
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  return res.json();
}

// Must match what the pages themselves query, so every URL renders real content.
export const TEACHERS_QUERY =
  "teacher_profiles?select=id,user_id,updated_at&user_id=not.is.null&verified=eq.true&limit=5000";
export const COURSES_QUERY =
  "courses?select=id,updated_at&is_published=eq.true&limit=5000";
