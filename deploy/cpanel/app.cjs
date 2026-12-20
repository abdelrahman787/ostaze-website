// cPanel "Setup Node.js App" startup file: loads the ES-module server build.
// Node 20 has no global WebSocket, which supabase-js needs at startup; Node 22+
// has one, so the ws shim only fills that gap.
if (typeof globalThis.WebSocket === "undefined") {
  globalThis.WebSocket = require("ws");
}
import("./.output/server/index.mjs");
