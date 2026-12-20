# Deployment (portable Node.js / Nitro)

- Node.js: >= 22 (tested on 22.22)
- Build: `npm install && npm run build:node` (sets `NITRO_PRESET=node-server`)
- Start: `npm run start` → `node .output/server/index.mjs` (listens on `PORT`, default 3000)
- Output: `.output/` (`server/` = server bundle, `public/` = static assets)
- Health check: `GET /api/health` → `{"status":"ok"}`, `Cache-Control: no-store`
- Build-time environment (required, no fallback; copy `.env.example` to `.env`): `VITE_SUPABASE_URL`,
  `VITE_SUPABASE_PUBLISHABLE_KEY` (`VITE_SUPABASE_PROJECT_ID` is derived from the URL when unset).
- Runtime environment (server): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (SSR auth + public data),
  `SUPABASE_SERVICE_ROLE_KEY` (admin recovery server functions only), `ZOOM_ACCOUNT_ID` / `ZOOM_CLIENT_ID` /
  `ZOOM_CLIENT_SECRET` (Zoom server functions), `PORT` (set by the host).
- No Lovable-only runtime dependency: the Node build runs standalone (verified with the node-server preset).
- Performance check: start the server, then `BASE=http://localhost:3000 npm run perf:budget` (fails if homepage JS > 180 KB gzip).
- Sitemap check: `BASE=http://localhost:3000 node scripts/audit-sitemap-live.mjs`.

## cPanel (Setup Node.js App)
1. Build with `.env` filled, then package: `npm ci && npm run build:node && LAYOUT=home scripts/package-cpanel.sh`.
   Upload the zip to `/home/<user>` and extract it there: it writes `ostaze-app/` (`.output/`, `app.cjs`,
   `node_modules/ws`) and `public_html/` (the built files plus `.htaccess`, for the main domain, whose Document
   Root cPanel keeps at `public_html`). Before extracting, delete `ostaze-app/.output` and `public_html/assets`
   so no stale files linger. Without `LAYOUT=home` the zip holds only the app folder's contents.
2. cPanel → **Setup Node.js App** → Create Application: Node.js 22 if offered (20 works via the `ws` shim in
   `deploy/cpanel/app.cjs`), mode *Production*, application root = that folder, application URL = the (sub)domain
   with an empty path, startup file = `app.cjs`. Do not run "NPM Install"; everything needed is in the zip.
3. Add the runtime environment variables above in the same screen (never in a committed file), then **Restart**.
   cPanel's Passenger sets `PORT`; the server listens on it.
4. The domain's Document Root must hold the built files: the main domain uses `public_html` (filled by the
   zip); a subdomain can instead point its **Document Root** (cPanel → Domains) at `<app folder>/.output/public`. The zip
   ships `.output/public/.htaccess` (from `deploy/cpanel/htaccess`: Passenger block, LiteSpeed bot-check
   exemption, long cache for hashed files), so LiteSpeed serves JS/CSS/fonts/images itself and only pages reach
   Node; served through Node, a first visit queued ~30 files behind the host's per-client limits and froze for
   minutes. If the app's Node version or folder changes, update the Passenger lines in that file.
5. Verify: `curl -i https://<domain>/api/health` returns 200 `{"status":"ok"}`; an unknown path returns a real 404.
6. Supabase Auth → URL Configuration: Site URL = the domain; Redirect URLs must include
   `https://<domain>/auth/callback` and `https://<domain>/auth/callback?next=/reset-password` (see
   `getAuthCallbackUrl` in `src/lib/passwordRecovery.ts`).

## Deferred SEO
- Separate `/en/` URLs with reciprocal hreflang. Today the server response is Arabic, so only Arabic is independently indexable; no hreflang is emitted.

## Supabase scheduled jobs
WhatsApp session reminders run from `pg_cron` every 5 minutes (needs the `pg_cron` and `pg_net` extensions). The
cron secret is read from `public.internal_secrets` (created by drizzle 0001), so nothing secret lives in the job:
```sql
select cron.schedule('send-session-reminders', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/send-session-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from public.internal_secrets where name = 'session_reminders_cron')),
    body := '{}'::jsonb);
$job$);
```
