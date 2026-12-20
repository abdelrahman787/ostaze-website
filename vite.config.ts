// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from "vite";

// Supabase connection comes only from the environment (.env or the shell); see
// .env.example. No fallback, so a build can never point at the wrong project.
const env = {
  ...loadEnv("production", process.cwd(), "VITE_"),
  ...process.env,
};
function requireEnv(name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} must be set (see .env.example)`);
  return value;
}
const SUPABASE_URL = requireEnv("VITE_SUPABASE_URL");
const SUPABASE_PUBLISHABLE_KEY = requireEnv("VITE_SUPABASE_PUBLISHABLE_KEY");
const SUPABASE_PROJECT_ID =
  env.VITE_SUPABASE_PROJECT_ID || new URL(SUPABASE_URL).hostname.split(".")[0];

export default defineConfig({
  // `npm run build:node` builds the Node server that runs on cPanel
  // (Setup Node.js App -> .output/server/index.mjs); plain `vite build` keeps
  // the Cloudflare default.
  nitro:
    process.env.OSTAZE_NODE_BUILD === "1"
      ? { preset: "node-server", output: { dir: ".output" } }
      : undefined,
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(SUPABASE_URL),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        SUPABASE_PUBLISHABLE_KEY,
      ),
      "import.meta.env.VITE_SUPABASE_PROJECT_ID":
        JSON.stringify(SUPABASE_PROJECT_ID),
    },
  },
});
