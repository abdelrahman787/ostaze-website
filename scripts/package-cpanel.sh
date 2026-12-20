#!/usr/bin/env bash
# Builds the cPanel upload: .output (npm run build:node), the startup file and the
# ws shim it needs on Node 20. Usage: scripts/package-cpanel.sh [out.zip]
#   default:       extract in /home/<user>/ostaze-app (subdomain whose Document
#                  Root is ostaze-app/.output/public)
#   LAYOUT=home:   extract in /home/<user>; also fills public_html, the fixed
#                  Document Root of the main domain (ostaze.com)
set -euo pipefail
OUT="${1:-ostaze-cpanel-node.zip}"
[ -d .output/server ] || { echo "Run npm run build:node first" >&2; exit 1; }
STAGE="$(mktemp -d)"
APP="$STAGE"
[ "${LAYOUT:-}" = home ] && APP="$STAGE/ostaze-app" && mkdir -p "$APP"
cp -r .output "$APP/"
# The Document Root holds the built files: LiteSpeed serves them, Node only the pages.
cp deploy/cpanel/htaccess "$APP/.output/public/.htaccess"
cp deploy/cpanel/app.cjs "$APP/app.cjs"
mkdir -p "$APP/node_modules"
cp -r node_modules/ws "$APP/node_modules/ws"
[ "${LAYOUT:-}" = home ] && cp -r "$APP/.output/public" "$STAGE/public_html"
rm -f "$OUT"
OUT_ABS="$(cd "$(dirname "$OUT")" && pwd)/$(basename "$OUT")"
if [ "${LAYOUT:-}" = home ]; then
  (cd "$STAGE" && zip -qr "$OUT_ABS" ostaze-app public_html)
else
  (cd "$STAGE" && zip -qr "$OUT_ABS" .output app.cjs node_modules)
fi
rm -rf "$STAGE"
echo "Wrote $OUT_ABS"
