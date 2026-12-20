#!/usr/bin/env node
/**
 * Copies every Lovable-hosted image (/__l5e/assets-v1/...) into public/ under the
 * same path, so the existing URLs keep working off Lovable (cPanel, any host).
 *
 * Usage: node scripts/fetch-lovable-assets.mjs https://ostazze-learn-hub.lovable.app
 *        (any host that still serves the old Lovable site)
 * Re-runnable: files already in public/ are skipped.
 */
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  readdirSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";

const base = (process.argv[2] || "").replace(/\/$/, "");
if (!/^https:\/\//.test(base)) {
  console.error(
    "Pass the old Lovable site URL, e.g. https://ostazze-learn-hub.lovable.app",
  );
  process.exit(1);
}

const URL_RE = /\/__l5e\/assets-v1\/[0-9a-f-]{36}\/[A-Za-z0-9._-]+/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|json|css)$/.test(name)) out.push(p);
  }
  return out;
}

const urls = new Set();
for (const file of walk("src")) {
  for (const m of readFileSync(file, "utf8").matchAll(URL_RE)) urls.add(m[0]);
}
console.log(`Found ${urls.size} Lovable-hosted assets`);

let fetched = 0;
let skipped = 0;
const failed = [];
for (const url of [...urls].sort()) {
  const target = join("public", url);
  if (existsSync(target)) {
    skipped++;
    continue;
  }
  try {
    const res = await fetch(base + url);
    const type = res.headers.get("content-type") || "";
    if (!res.ok || type.includes("text/html"))
      throw new Error(`${res.status} ${type}`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, Buffer.from(await res.arrayBuffer()));
    fetched++;
  } catch (e) {
    failed.push(`${url} (${e.message})`);
  }
}

console.log(
  `Downloaded ${fetched}, already present ${skipped}, failed ${failed.length}`,
);
if (failed.length) {
  console.error(failed.join("\n"));
  process.exit(1);
}
