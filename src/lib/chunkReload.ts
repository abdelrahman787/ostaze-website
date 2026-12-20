// After a deploy, an open tab can ask for page chunks that no longer exist;
// one reload fetches the new version. A chunk that keeps failing (server
// error, a hosting bot check answering instead of the file) must not turn
// that into a reload loop, so each page auto-reloads at most once per window.
const KEY = "ostaze:chunk-reload";
const WINDOW_MS = 5 * 60 * 1000;

export const isChunkLoadError = (err: unknown): boolean => {
  if (!err) return false;
  const e = err as { name?: string; message?: string };
  const msg = `${e.name ?? ""} ${e.message ?? ""} ${typeof err === "string" ? err : ""}`;
  return /ChunkLoadError|Loading chunk|Loading CSS chunk|dynamically imported module|Failed to fetch dynamically|Importing a module script failed|Unable to preload CSS/i.test(
    msg,
  );
};

/** Reloads once per page per window; false when that reload was already spent. */
export function reloadOnceForFreshVersion(): boolean {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname;
  try {
    const last = JSON.parse(sessionStorage.getItem(KEY) || "null") as {
      path?: string;
      at?: number;
    } | null;
    if (last?.path === path && Date.now() - (last.at ?? 0) < WINDOW_MS)
      return false;
    sessionStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
  } catch {
    // No storage (private mode): never auto-reload, the error screen offers it.
    return false;
  }
  window.location.reload();
  return true;
}
