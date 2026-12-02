// CI live check of the Firefox VPN control plane with the app's own firefox.js (informational).
// Runs the real code against Mozilla from the CI runner: server list, a sign-in with an account that
// does not exist (expects errno 102 "unknown account"), and the Fastly 406 solver if Mozilla challenges.
import { mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const tmp = join(here, ".fxtest"); mkdirSync(tmp, { recursive: true });
copyFileSync(join(here, "../ui/js/firefox.js"), join(tmp, "firefox.js"));
writeFileSync(join(tmp, "core.js"), `
const m = new Map();
export const load = (k, d) => (m.has(k) ? JSON.parse(m.get(k)) : d);
export const save = (k, v) => m.set(k, JSON.stringify(v));
export const toEn = (s) => String(s);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function http(method, url, { headers = [], body = null, timeout = 20, noRedirect = false } = {}) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeout * 1000);
  try {
    const r = await fetch(url, { method, headers, body: body ?? undefined, redirect: noRedirect ? "manual" : "follow", signal: ac.signal });
    const hs = {}; r.headers.forEach((v, k) => { if (k !== "set-cookie") hs[k] = [v]; });
    const sc = r.headers.getSetCookie?.() || []; if (sc.length) hs["set-cookie"] = sc;
    globalThis.__log.push(method + " " + url + " -> " + r.status);
    return { status: r.status, body: await r.text(), headers: hs, via: "direct" };
  } finally { clearTimeout(t); }
}`);
globalThis.__log = [];
const { firefox, fxServers } = await import(pathToFileURL(join(tmp, "firefox.js")).href);
const out = [];
try { const l = await firefox.countries(true); out.push(`countries: ${l.length} (${l.map((c) => c.cc + (c.locked ? "*" : "")).join(" ")})`); out.push("servers REC: " + JSON.stringify(await fxServers(""))); }
catch (e) { out.push("countries FAILED: " + (e.code || "") + " " + e.message); }
try { await firefox.login("sabi-ping-ci-" + Date.now() + "@example.com", "not-a-real-password-123"); out.push("login: unexpected success"); }
catch (e) { out.push(`login (fake account): ${e.code} errno=${e.errno} ${e.message}` + (e.errno === 102 ? "  => protocol OK" : "")); }
out.push("requests:\n  " + globalThis.__log.join("\n  "));
console.log(out.join("\n"));
