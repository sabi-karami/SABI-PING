// SABI PING Desktop — Firefox VPN (Mozilla's free "IP Protection" in the Firefox browser).
// Windows port of the Android engine (FxaAuthRepository, GuardianClient, ServerListClient,
// FastlyChallengeSolver, MozillaReach, FoxyBox).
// Control plane: Firefox Account (onepw login + email code) -> OAuth token -> Guardian proxy pass.
// Data plane: Xray HTTP outbound over TLS to Mozilla's Fastly edge, `Proxy-Authorization: Bearer <pass>`,
// exactly what Firefox sends (HTTPS proxy, CONNECT inside TLS, HTTP/2 then HTTP/1.1).
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { http, load, save, toEn, sleep } from "./core.js";

const FXA = "https://api.accounts.firefox.com/v1";
const OAUTH = "https://oauth.accounts.firefox.com/v1/token";
const OAUTH_ALT = "https://api.accounts.firefox.com/v1/oauth/token";
const GUARDIAN = "https://vpn.mozilla.org/api/v1/fpn";
const SERVER_LIST = "https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/vpn-serverlist/records";
const CLIENT_ID = "5882386c6d801776";
const SCOPE = "profile https://identity.mozilla.com/apps/vpn";
const PROTO = "identity.mozilla.com/picl/v1/";
export const REC = "REC";
const CP_UA = "MozillaVPN/2.24.0 (sys:windows 10.0)";
export const FIREFOX_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:159.0) Gecko/20100101 Firefox/159.0";
const HTML_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
/** Hosts whose Fastly bot challenge we answer and whose cookies we keep. */
const TRUSTED = ["vpn.mozilla.org", "api.accounts.firefox.com", "oauth.accounts.firefox.com", "accounts.firefox.com", "firefox.settings.services.mozilla.com"];

export class FxError extends Error {
  constructor(code, message, errno = null, extra = {}) { super(message || code); this.code = code; this.errno = errno; Object.assign(this, extra); }
}

// ───── crypto (WebCrypto) ─────
const te = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s) => Uint8Array.from(s.match(/../g).map((x) => parseInt(x, 16)));
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const b64url = (b) => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function hkdf(ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode(info) }, k, len * 8));
}
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, typeof data === "string" ? te.encode(data) : data));
}
/** onepw: quickStretch (PBKDF2 1000) then HKDF "authPW". */
export async function authPW(email, password) {
  const k = await crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const qs = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: te.encode(PROTO + "quickStretch:" + email), iterations: 1000 }, k, 256));
  return hex(await hkdf(qs, PROTO + "authPW", 32));
}
/** Hawk header signed with the session token (fxa-auth-server). */
export async function hawk(method, url, sessionToken, body) {
  const x = await hkdf(unhex(sessionToken), PROTO + "sessionToken", 64);
  const id = hex(x.slice(0, 32)), key = x.slice(32, 64);
  const u = new URL(url);
  const ts = Math.floor(Date.now() / 1000), nonce = b64url(crypto.getRandomValues(new Uint8Array(6)));
  let hash = "";
  if (body) hash = b64(await crypto.subtle.digest("SHA-256", te.encode("hawk.1.payload\napplication/json\n" + body + "\n")));
  const port = u.port || (u.protocol === "https:" ? "443" : "80");
  const norm = `hawk.1.header\n${ts}\n${nonce}\n${method.toUpperCase()}\n${u.pathname}${u.search}\n${u.hostname}\n${port}\n${hash}\n\n`;
  const mac = b64(await hmac(key, norm));
  return `Hawk id="${id}", ts="${ts}", nonce="${nonce}", mac="${mac}"` + (hash ? `, hash="${hash}"` : "");
}
/** JWT expiry in local-clock seconds (corrects for a wrong PC clock, like the Android engine). */
export function jwtExp(tok, now = Math.floor(Date.now() / 1000)) {
  try {
    const p = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const exp = +p.exp || 0; if (exp <= 0) return 0;
    const start = +p.nbf > 0 ? +p.nbf : +p.iat > 0 ? +p.iat : 0;
    return start > 0 && exp > start && Math.abs(now - start) > 60 ? now + (exp - start) : exp;
  } catch { return 0; }
}
const epoch = (v) => { const n = +v; return n > 1e12 ? Math.floor(n / 1000) : n > 0 ? n : 0; };

// ───── cookies (Fastly challenge clearance) ─────
const JAR = "fx.cookies";
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } };
const jarLoad = () => (load(JAR, []) || []).filter((c) => c && (!c.exp || c.exp > Date.now()));
const jarSave = (list) => save(JAR, list.slice(-80));
function jarPut(list, cookies) {
  for (const c of cookies) {
    for (let i = list.length - 1; i >= 0; i--) if (list[i].name === c.name && list[i].host === c.host) list.splice(i, 1);
    if (!c.del) list.push(c);
  }
}
export function parseSetCookie(url, values) {
  const reqHost = hostOf(url), out = [];
  for (const v of values || []) {
    const parts = String(v).split(";").map((x) => x.trim());
    const eq = parts[0].indexOf("="); if (eq <= 0) continue;
    const c = { name: parts[0].slice(0, eq).trim(), value: parts[0].slice(eq + 1).trim(), host: reqHost, exp: Date.now() + 24 * 3600e3 };
    for (const a of parts.slice(1)) {
      const [k, ...rest] = a.split("="); const val = rest.join("=").trim(), key = k.trim().toLowerCase();
      if (key === "domain" && val) { const d = val.replace(/^\./, "").toLowerCase(); if (reqHost === d || reqHost.endsWith("." + d)) c.host = d; }
      else if (key === "max-age") { const s = parseInt(val, 10); if (!isNaN(s)) { if (s <= 0) c.del = true; else c.exp = Date.now() + s * 1000; } }
      else if (key === "expires") { const t = Date.parse(val); if (!isNaN(t)) { if (t <= Date.now()) c.del = true; else c.exp = t; } }
    }
    out.push(c);
  }
  return out;
}
export function cookieHeader(url, list) {
  const host = hostOf(url), seen = new Set(), out = [];
  for (const c of list.filter((c) => host === c.host || host.endsWith("." + c.host)).sort((a, b) => b.host.length - a.host.length)) {
    if (seen.has(c.name)) continue; seen.add(c.name); out.push(c.name + "=" + c.value);
  }
  return out.join("; ");
}

// ───── reach (direct, or a split TLS ClientHello when the filter resets Mozilla's handshake) ─────
const MODES = ["direct", "record", "tcp"];
let reach = { mode: "direct", at: 0 };
export const reachMode = () => reach.mode;
/** Finds a working path to Mozilla with a short GET (any HTTP answer counts), so a POST never waits on a blackholed path. */
export async function probeReach() {
  if (Date.now() - reach.at < 10 * 60e3) return reach.mode;
  for (const m of MODES) {
    try {
      const r = await http("GET", "https://api.accounts.firefox.com/__heartbeat__", { headers: [["User-Agent", CP_UA], ["Accept", "application/json"]], proxy: true, split: m === "direct" ? "" : m, timeout: 8 });
      if (r.via === "tunnel") return "direct";
      reach = { mode: m, at: Date.now() };
      return m;
    } catch {}
  }
  return "direct";
}
async function reachHttp(method, url, opts) {
  if (method !== "GET" && Date.now() - reach.at >= 10 * 60e3) await probeReach();
  const fresh = Date.now() - reach.at < 10 * 60e3;
  const order = fresh ? [reach.mode, ...MODES.filter((m) => m !== reach.mode)] : MODES;
  let last;
  for (const m of order) {
    try {
      const r = await http(method, url, { ...opts, proxy: true, split: m === "direct" ? "" : m });
      // Through a running tunnel the split setting is ignored; only remember real decisions.
      if (r.via !== "tunnel") reach = { mode: m, at: Date.now() };
      return r;
    } catch (e) {
      last = e;
      const s = String(e);
      if (/BAD_URL|SPLIT_HOST/.test(s)) break;
      // A POST that timed out may already have been processed; don't send it again.
      if (method !== "GET" && /timed? ?out/i.test(s)) break;
    }
  }
  reach.at = 0;
  throw last;
}
/** One request with the persistent (or a given) cookie jar. */
async function send(method, url, { headers = [], body = null, jar = null, noRedirect = false, timeout = 25 } = {}) {
  const list = jar || jarLoad();
  const ck = cookieHeader(url, list);
  const hs = headers.filter(([k]) => k.toLowerCase() !== "cookie");
  if (ck) hs.push(["Cookie", ck]);
  const r = await reachHttp(method, url, { headers: hs, body, timeout, noRedirect });
  const sc = r.headers?.["set-cookie"];
  if (sc?.length) { const parsed = parseSetCookie(url, sc); if (jar) jarPut(jar, parsed); else { const l = jarLoad(); jarPut(l, parsed); jarSave(l); } }
  return { status: r.status, body: r.body || "", headers: r.headers || {} };
}
const header1 = (r, k) => { const v = r.headers?.[k.toLowerCase()]; return Array.isArray(v) ? v[0] : v ?? null; };

// ───── Fastly bot challenge (HTTP 406), port of FastlyChallengeSolver.kt ─────
const CH_PREFIX = /\/_fs-ch-[A-Za-z0-9]+/;
const POW_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
export const isChallenge = (t) => !!t && t.length < 2e6 && CH_PREFIX.test(t) && (/Client Challenge/i.test(t) || t.includes("script.js") || t.includes("fst-post-back"));

/** JS literal -> JSON (single quotes, bare keys, undefined), enough for the challenge `init(...)`. */
function js2json(src) {
  let out = "", i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '"' || ch === "'") {
      let j = i + 1, s = "";
      while (j < src.length && src[j] !== ch) { if (src[j] === "\\") { s += src[j] + src[j + 1]; j += 2; } else { s += src[j] === '"' ? '\\"' : src[j]; j++; } }
      if (ch === "'") s = s.replace(/\\'/g, "'");
      out += '"' + s + '"'; i = j + 1; continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i; while (j < src.length && /[\w$]/.test(src[j])) j++;
      const id = src.slice(i, j); let k = j; while (/\s/.test(src[k] || "")) k++;
      out += src[k] === ":" ? JSON.stringify(id) : ["true", "false", "null"].includes(id) ? id : "null";
      i = j; continue;
    }
    out += ch; i++;
  }
  return JSON.parse(out.replace(/,\s*([\]}])/g, "$1"));
}
const skipWs = (s, i) => { while (i < s.length && /\s/.test(s[i])) i++; return i; };
/** Reads one literal (string, array, object, number) at i; {v, end} or null. */
function readValue(s, i) {
  const c = s[i];
  if (c === '"' || c === "'") {
    let j = i + 1; while (j < s.length && s[j] !== c) j += s[j] === "\\" ? 2 : 1;
    if (j >= s.length) return null;
    try { return { v: js2json(s.slice(i, j + 1)), end: j + 1 }; } catch { return null; }
  }
  if (c === "[" || c === "{") {
    let depth = 0, j = i;
    for (; j < s.length; j++) {
      const x = s[j];
      if (x === '"' || x === "'") { let k = j + 1; while (k < s.length && s[k] !== x) k += s[k] === "\\" ? 2 : 1; j = k; continue; }
      if (x === "[" || x === "{") depth++;
      else if (x === "]" || x === "}") { if (--depth === 0) break; }
    }
    if (depth !== 0) return null;
    try { return { v: js2json(s.slice(i, j + 1)), end: j + 1 }; } catch { return null; }
  }
  const m = /^-?\d+(\.\d+)?/.exec(s.slice(i, i + 40));
  return m ? { v: +m[0], end: i + m[0].length } : null;
}
export function parseChallengeInit(script, prefix = "") {
  const re = /\binit\s*\(\s*\[/g, starts = [];
  let m; while ((m = re.exec(script))) starts.push(m.index + m[0].length - 1);
  let legacy = null;
  for (const st of starts.reverse()) {
    const arr = readValue(script, st);
    if (!arr || !Array.isArray(arr.v) || !arr.v.length || arr.v.length > 16) continue;
    let i = skipWs(script, arr.end); if (script[i] !== ",") continue;
    const tok = readValue(script, skipWs(script, i + 1));
    if (!tok || typeof tok.v !== "string" || !tok.v) continue;
    i = skipWs(script, tok.end);
    const valid = arr.v.every((x) => x && typeof x === "object" && x.ty);
    if (script[i] === ",") {
      const p = readValue(script, skipWs(script, i + 1));
      const j = p ? skipWs(script, p.end) : -1;
      if (p && (script[j] === ")" || script[j] === ",") && (!prefix || p.v === prefix) && valid) return { challenges: arr.v, token: tok.v };
    } else if (script[i] === ")" && valid && !legacy) legacy = { challenges: arr.v, token: tok.v };
  }
  if (legacy) return legacy;
  throw new Error("could not read the Fastly challenge");
}
export async function solvePow(base, target) {
  target = String(target || "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(target)) return null;
  for (const a of POW_ALPHABET) {
    const hs = await Promise.all([...POW_ALPHABET].map((b) => crypto.subtle.digest("SHA-256", te.encode(base + a + b))));
    const k = hs.findIndex((h) => hex(h) === target);
    if (k >= 0) return a + POW_ALPHABET[k];
  }
  return null;
}
const str = (v) => (v == null ? "" : String(v));
async function answerChallenge(ch, prefixUrl, base, token, ua, jar) {
  const d = ch.data || {};
  switch (ch.ty) {
    case "pow": {
      const ans = await solvePow(str(d.base), str(d.hash));
      if (ans == null) throw new Error("no proof-of-work solution");
      return { ty: "pow", base: str(d.base), answer: ans, hmac: str(d.hmac), expires: str(d.expires) };
    }
    case "pat": {
      const r = await send("POST", prefixUrl + "/pat?token=" + encodeURIComponent(token), { headers: [["User-Agent", ua], ["Accept", "text/plain"], ["Content-Type", "application/json"], ["Origin", base], ["Accept-Encoding", "identity"]], body: "", jar, noRedirect: true, timeout: 30 });
      if (r.status === 400 || r.status === 401) return { ty: "pat", auth: "" };
      if (r.status < 200 || r.status >= 300) throw new Error("PAT HTTP " + r.status);
      let auth = ""; try { auth = JSON.parse(r.body).auth || ""; } catch {}
      if (!auth) throw new Error("empty PAT");
      return { ty: "pat", auth };
    }
    case "clientmetrics":
      return { ty: "clientmetrics", webdriver: false, bot_detection_result: { bot_detected: false, bot_kind: null }, browser_metrics: { client_data: "{}", error_trace: null }, detector_results: {}, v: 2 };
    case "captcha": throw new Error("CAPTCHA");
    default: throw new Error("unsupported challenge " + ch.ty);
  }
}
async function solveOn(base, ua) {
  const jar = [];
  const get = (url, accept = HTML_ACCEPT) => send("GET", url, { headers: [["User-Agent", ua], ["Accept", accept], ["Accept-Encoding", "identity"]], jar, noRedirect: true, timeout: 30 });
  let page; try { page = await get(base + "/"); } catch { return false; }
  if (!isChallenge(page.body)) return false;
  const prefix = page.body.match(CH_PREFIX)[0], prefixUrl = base + prefix;
  const sc = await get(prefixUrl + "/script.js?reload=true", "*/*");
  if (sc.status !== 200) throw new Error("challenge script HTTP " + sc.status);
  let { challenges, token } = parseChallengeInit(sc.body, prefix);
  for (let round = 0; round < 8; round++) {
    const data = [];
    for (const ch of challenges) data.push(await answerChallenge(ch, prefixUrl, base, token, ua, jar));
    const r = await send("POST", prefixUrl + "/fst-post-back", { headers: [["User-Agent", ua], ["Content-Type", "application/json"], ["Accept", "application/json"], ["Origin", base], ["Accept-Encoding", "identity"]], body: JSON.stringify({ token, data }), jar, noRedirect: true, timeout: 30 });
    if (r.status < 200 || r.status >= 300) throw new Error("post-back HTTP " + r.status);
    let j = {}; try { j = JSON.parse(r.body || "{}"); } catch {}
    if (j.status === "success") {
      const v = await get(base + "/");
      if (isChallenge(v.body)) throw new Error("challenge cookie not accepted on this IP");
      if (!jar.length) throw new Error("no clearance cookie");
      // Same clearance for every Mozilla host we call (FastlyChallengeSolver.installChallengeCookies).
      const l = jarLoad();
      for (const c of jar) { jarPut(l, [c]); for (const host of TRUSTED) jarPut(l, [{ ...c, host }]); }
      jarSave(l);
      return true;
    }
    if (!Array.isArray(j.ch) || !j.ch.length || !j.tok) throw new Error("unexpected post-back");
    challenges = j.ch; token = j.tok;
  }
  throw new Error("challenge did not complete");
}
let solving = null;
async function solveChallenge(origin) {
  const u = new URL(origin);
  if (u.protocol !== "https:" || !TRUSTED.includes(u.hostname)) throw new Error("untrusted challenge origin");
  if (solving) return solving;
  solving = (async () => {
    let last = null;
    for (const base of [...new Set([u.origin, "https://api.accounts.firefox.com", "https://accounts.firefox.com"])]) {
      for (const ua of [FIREFOX_UA, CP_UA]) {
        try { if (await solveOn(base, ua)) return; } catch (e) { last = e; if (String(e?.message) === "CAPTCHA") throw e; }
      }
    }
    throw last || new Error("no challenge page");
  })().finally(() => { solving = null; });
  return solving;
}

// ───── control-plane call ─────
async function call(method, url, { json = undefined, bearer = null, session = null, ua = CP_UA, timeout = 25, accept = "application/json" } = {}) {
  const body = json !== undefined ? JSON.stringify(json) : method === "POST" ? "" : null;
  for (let attempt = 0; ; attempt++) {
    const headers = [["User-Agent", ua], ["Accept", accept], ["Accept-Encoding", "identity"]];
    if (body !== null) headers.push(["Content-Type", "application/json"]);
    if (bearer) headers.push(["Authorization", "Bearer " + bearer]);
    if (session) headers.push(["Authorization", await hawk(method, url, session, body)]);
    let r;
    try { r = await send(method, url, { headers, body, timeout }); }
    catch (e) { throw new FxError("FX_REACH", String(e)); }
    // Mozilla's edge rejects browser-like UAs on the FxA API with a bare 406 (CI-verified); the VPN client UA is accepted.
    if (r.status === 406 && ua !== CP_UA && !r.body) { ua = CP_UA; continue; }
    if (r.status === 406 && attempt < 3 && TRUSTED.includes(hostOf(url))) {
      try { await solveChallenge(new URL(url).origin); } catch (e) { throw new FxError("FX_BLOCKED", String(e?.message || e)); }
      continue;
    }
    let j = null; try { j = r.body ? JSON.parse(r.body) : {}; } catch { j = null; }
    return { status: r.status, j, text: r.body, headers: r.headers };
  }
}
function fxaFail(r) {
  if (r.status === 406 || (r.status === 429 && !r.j)) return new FxError("FX_BLOCKED", "HTTP " + r.status);
  const errno = r.j?.errno ?? null;
  return new FxError("FX_API", r.j?.message || r.j?.error || "HTTP " + r.status, errno, { status: r.status, email: r.j?.email, verificationMethod: r.j?.verificationMethod });
}
function quotaFrom(r) {
  const n = (k) => { const v = header1(r, "x-" + k) ?? header1(r, k); return v != null && v !== "" && !isNaN(+v) ? +v : null; };
  const st = { max: n("quota-limit"), left: n("quota-remaining"), reset: n("quota-reset") };
  return st.max != null || st.left != null ? { ...st, at: Date.now() } : null;
}

// ───── stored account ─────
const KEY = "fx.acct";
const get = () => load(KEY, null);
const put = (a) => save(KEY, a);

async function oauthFromSession(session) {
  const body = { client_id: CLIENT_ID, grant_type: "fxa-credentials", scope: SCOPE, access_type: "offline" };
  let last;
  for (const url of [OAUTH_ALT, OAUTH]) {
    const r = await call("POST", url, { json: body, session });
    if (r.status === 200 && r.j?.access_token) return r.j;
    last = fxaFail(r);
    if (r.status === 400 && (last.errno === 104 || last.errno === 138)) throw new FxError("FX_UNVERIFIED", last.message, last.errno);
    if (r.status === 401 && (last.errno === 110 || last.errno === 111)) throw new FxError("NEEDS_LOGIN", "session expired", last.errno);
  }
  // Fallback used by the Android engine: OAuth authorization code + PKCE signed with the session.
  try { return await oauthCode(session); } catch (e) { if (e.code === "FX_UNVERIFIED") throw e; }
  throw last;
}
async function oauthCode(session) {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", te.encode(verifier)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const r = await call("POST", FXA + "/oauth/authorization", { json: { client_id: CLIENT_ID, response_type: "code", scope: SCOPE, state, access_type: "offline", code_challenge: challenge, code_challenge_method: "S256" }, session });
  if (r.status !== 200 || !r.j?.code || r.j.state !== state) {
    const e = fxaFail(r);
    if (e.errno === 104 || e.errno === 138) throw new FxError("FX_UNVERIFIED", e.message, e.errno);
    throw e;
  }
  const t = await call("POST", OAUTH_ALT, { json: { client_id: CLIENT_ID, grant_type: "authorization_code", code: r.j.code, code_verifier: verifier } });
  if (t.status === 200 && t.j?.access_token) return t.j;
  throw fxaFail(t);
}
function storeTokens(a, t) {
  a.accessToken = t.access_token;
  if (t.refresh_token) a.refreshToken = t.refresh_token;
  a.atExp = Math.floor(Date.now() / 1000) + (+t.expires_in > 0 ? +t.expires_in : 3600);
  put(a); return a;
}

export const firefox = {
  get,
  signedIn: () => !!get()?.refreshToken || !!get()?.accessToken,

  /** Step 1: email + password. Returns {verified, method} — method: "email-otp" | "totp-2fa" | "". */
  async login(email, password) {
    email = String(email || "").trim();
    if (!email || !password) throw new FxError("FX_INPUT", "email/password");
    let em = email;
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await call("POST", FXA + "/account/login?keys=false", { json: { email: em, authPW: await authPW(em, password), reason: "signin", verificationMethod: "email-otp", service: "sync" } });
      if (r.status === 200 && r.j?.sessionToken) {
        const a = { email: em, uid: r.j.uid, session: r.j.sessionToken, verified: !!r.j.verified, method: r.j.verificationMethod || (r.j.verified ? "" : "email-otp"), created: Date.now() };
        put(a);
        if (a.verified) await firefox.finish();
        return { verified: a.verified, method: a.method };
      }
      const e = fxaFail(r);
      // 120: the account was registered with different letter case; Mozilla tells us which.
      if (e.errno === 120 && e.email && e.email !== em) { em = e.email; continue; }
      throw e;
    }
    throw new FxError("FX_API", "login");
  },
  /** Session token handed over by Mozilla's own sign-in page (in-app window, like Android). */
  async webSession(token, email = "") {
    token = String(token || "").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(token)) throw new FxError("FX_INPUT", "token");
    const a = { email: String(email || ""), session: token, verified: false, method: "", created: Date.now(), web: true };
    put(a);
    // Mozilla's page may still be confirming (email code); wait up to ~3 minutes.
    for (let i = 0; i < 60 && !a.verified; i++) {
      const r = await call("GET", FXA + "/recovery_email/status", { session: token, timeout: 15 }).catch(() => null);
      if (r?.status === 200 && r.j) { if (r.j.email && !a.email) a.email = r.j.email; if (r.j.verified) { a.verified = true; put(a); break; } }
      else if (r?.status === 401) throw new FxError("NEEDS_LOGIN", "session expired", r.j?.errno ?? null);
      await sleep(3000);
    }
    if (!a.verified) throw new FxError("FX_UNVERIFIED", "verification timed out");
    return firefox.finish();
  },
  reach: () => probeReach(),
  /** Step 2: the 6-digit code Mozilla emailed, or the authenticator (TOTP) code. */
  async verify(code) {
    const a = get(); if (!a?.session) throw new FxError("FX_NO_SESSION");
    const digits = toEn(String(code || "")).replace(/[\s-]/g, "");
    if (!/^[0-9]{6,8}$/.test(digits)) throw new FxError("FX_CODE", "code");
    const totp = a.method === "totp-2fa";
    const r = await call("POST", FXA + (totp ? "/session/verify/totp" : "/session/verify_code"), { json: totp ? { code: digits, service: "sync" } : { code: digits }, session: a.session });
    if (r.status !== 200 || (totp && r.j && r.j.success === false)) throw fxaFail(r.status === 200 ? { status: 400, j: { errno: 183, message: "invalid code" } } : r);
    a.verified = true; put(a);
    await firefox.finish();
  },
  async resend() {
    const a = get(); if (!a?.session) throw new FxError("FX_NO_SESSION");
    const r = await call("POST", FXA + "/session/resend_code", { json: {}, session: a.session });
    if (r.status !== 200) throw fxaFail(r);
  },
  /** Session -> OAuth (VPN scope) -> first proxy pass. Waits a little if Mozilla is still confirming. */
  async finish() {
    const a = get(); if (!a?.session) throw new FxError("FX_NO_SESSION");
    let t = null, last = null;
    for (let i = 0; i < 6 && !t; i++) {
      try { t = await oauthFromSession(a.session); }
      catch (e) { last = e; if (e.code !== "FX_UNVERIFIED") throw e; await sleep(3000); }
    }
    if (!t) throw last;
    storeTokens(a, t);
    await firefox.pass({ force: true }).catch((e) => { if (e.code === "FX_QUOTA") throw e; });
    return get();
  },
  async accessToken(force = false) {
    const a = get(); if (!a) throw new FxError("NEEDS_LOGIN");
    const now = Math.floor(Date.now() / 1000);
    if (!force && a.accessToken && a.atExp > now + 300) return a.accessToken;
    if (a.refreshToken) {
      let last = null;
      for (const url of [OAUTH, OAUTH_ALT]) {
        const r = await call("POST", url, { json: { client_id: CLIENT_ID, grant_type: "refresh_token", refresh_token: a.refreshToken, scope: SCOPE } });
        if (r.status === 200 && r.j?.access_token) return storeTokens(a, r.j).accessToken;
        last = fxaFail(r);
        if ((r.status === 400 || r.status === 401) && (last.errno === 108 || last.errno === 110 || /invalid_grant|invalid token|unknown refresh/i.test(last.message))) { firefox.forget(); throw new FxError("NEEDS_LOGIN", "refresh token revoked"); }
      }
      if (!a.session) throw last;
    }
    if (a.session) return storeTokens(a, await oauthFromSession(a.session)).accessToken;
    throw new FxError("NEEDS_LOGIN");
  },
  /** Guardian proxy pass (the Bearer the edge wants). Cached until 10 min before it expires. */
  async pass({ force = false } = {}) {
    const a0 = get(); if (!a0) throw new FxError("NEEDS_LOGIN");
    const now = Math.floor(Date.now() / 1000);
    if (!force && a0.pass && a0.passExp > now + 600) return a0.pass;
    let at = await firefox.accessToken();
    for (let round = 0; round < 3; round++) {
      const r = await call("GET", GUARDIAN + "/token", { bearer: at, accept: "application/json" });
      if (r.status === 200 && r.j?.token) {
        const a = get() || a0;
        a.pass = r.j.token; a.passExp = epoch(r.j.expires_at) || jwtExp(r.j.token) || now + 3600;
        const q = quotaFrom(r); if (q) a.quota = q;
        put(a);
        return a.pass;
      }
      if (r.status === 401 || r.status === 403) {
        // First use on this account: activate IP Protection, then retry with a fresh access token.
        if (round === 0) await call("POST", GUARDIAN + "/activate", { bearer: at }).catch(() => {});
        else at = await firefox.accessToken(true);
        continue;
      }
      if (r.status === 429) {
        const q = quotaFrom(r);
        if (q && q.left != null && q.left <= 0) { const a = get(); if (a) { a.quota = q; put(a); } throw new FxError("FX_QUOTA", "quota exceeded"); }
        throw new FxError("FX_RATE", "rate limited");
      }
      if (r.status === 406) throw new FxError("FX_BLOCKED", "HTTP 406");
      throw new FxError("FX_PASS", "HTTP " + r.status);
    }
    throw new FxError("FX_PASS", "token rejected");
  },
  passValid: () => { const a = get(); return !!a?.pass && a.passExp > Date.now() / 1000 + 120; },
  passExp: () => get()?.passExp || 0,
  /** Monthly quota (bytes): from the pass response headers, else Guardian /status. */
  async status() {
    const at = await firefox.accessToken();
    const r = await call("GET", GUARDIAN + "/status", { bearer: at });
    const a = get();
    if (r.status !== 200 || !r.j) return a?.quota || null;
    const j = r.j, q = j.quota || j;
    const num = (...k) => { for (const x of k) if (q[x] != null && +q[x] >= 0) return +q[x]; return null; };
    const st = { max: num("max_bytes", "maxBytes", "quota_limit", "limit") ?? a?.quota?.max ?? null, left: num("remaining_bytes", "quota_remaining", "quotaRemaining", "remaining") ?? a?.quota?.left ?? null, at: Date.now() };
    if (a) { a.quota = st; put(a); }
    return st;
  },
  forget() { save(KEY, null); },
  async logout() {
    const a = get();
    if (a?.session) await call("POST", FXA + "/session/destroy", { json: {}, session: a.session, timeout: 10 }).catch(() => {});
    firefox.forget(); save("fx.lastGood", null);
  },

  // ───── server list (Remote Settings `main/vpn-serverlist`, like Firefox) ─────
  async countries(force = false) {
    const c = load("fx.list", null);
    if (!force && c && Date.now() - c.at < 6 * 3600e3 && c.list?.length && c.v === 2) return c.list;
    try {
      const r = await call("GET", SERVER_LIST, { ua: FIREFOX_UA });
      if (r.status !== 200 || !Array.isArray(r.j?.data)) throw new FxError("FX_LIST", "HTTP " + r.status);
      const by = new Map();
      for (const rec of r.j.data) {
        const cc = String(rec.code || "").toUpperCase(); if (!cc || /catchall/i.test(rec.name || "")) continue;
        const servers = [];
        for (const city of rec.cities || []) for (const s of city.servers || []) {
          if (s.quarantined || !s.hostname || !/^[a-z0-9.-]+$/i.test(s.hostname)) continue;
          servers.push({ host: s.hostname.toLowerCase(), port: +s.port || 443, city: city.name || "" });
        }
        if (!servers.length) continue;
        const prev = by.get(cc);
        if (prev) { for (const s of servers) if (!prev.servers.some((x) => x.host === s.host)) prev.servers.push(s); prev.locked = prev.locked && !!rec.locked; }
        else by.set(cc, { cc, name: rec.name || cc, servers, locked: !!rec.locked });
      }
      const list = [...by.values()];
      if (!list.length) throw new FxError("FX_LIST", "empty");
      save("fx.list", { at: Date.now(), list, v: 2 });
      return list;
    } catch (e) { if (c?.list?.length) return c.list; throw e; }
  },
};

/** Servers to try for a country: the country's own (random order), then the recommended anycast, then US. */
export async function fxServers(cc) {
  let list = [];
  try { list = await firefox.countries(); } catch { list = []; }
  const pick = (code) => (list.find((x) => x.cc === code)?.servers || []).slice().sort(() => Math.random() - 0.5);
  const out = [...pick(cc || REC)];
  for (const s of [...pick(REC), { host: "p.m1.fastly-masque.net", port: 2499 }, ...pick("US")]) if (!out.some((o) => o.host === s.host)) out.push(s);
  return out.slice(0, 3);
}

/** TLS ClientHello shaping, the same Xray finalmask presets the Direct engine uses. */
const MASKS = {
  record: { type: "fragment", settings: { packets: "tlshello", lengths: ["48-128"], delays: ["0"], maxSplit: "6" } },
  tcp: { type: "fragment", settings: { packets: "1-1", lengths: ["32-64"], delays: ["1-2"], maxSplit: "6" } },
};
/** One Xray outbound = Firefox's HTTPS proxy to one Mozilla edge. */
export function fxOutbound(server, pass, { version = 2, mask = "none", edgeIp = "" } = {}) {
  const ss = {
    network: "tcp", security: "tls",
    tlsSettings: { serverName: server.host, alpn: version === 2 ? ["h2", "http/1.1"] : ["http/1.1"], fingerprint: "firefox" },
  };
  if (MASKS[mask]) ss.finalmask = { tcp: [MASKS[mask]] };
  return {
    protocol: "http",
    settings: { servers: [{ address: edgeIp || server.host, port: server.port }], headers: { "Proxy-Authorization": "Bearer " + pass, "User-Agent": FIREFOX_UA } },
    streamSettings: ss,
  };
}
/** Attempt plan: [version, mask] in the order Firefox / the Android engine use. */
export function fxPlan(protocol = "auto", antiFilter = "auto") {
  const versions = protocol === "h1" ? [1] : protocol === "h2" ? [2] : [2, 1];
  const masks = antiFilter === "auto" ? ["none", "record", "tcp"] : [antiFilter];
  let plan = [];
  for (const m of masks) for (const v of versions) plan.push({ version: v, mask: m });
  // Auto everything: keep the connect time sane (plain H2, plain H1.1, record split, TCP split).
  if (protocol === "auto" && antiFilter === "auto") plan = [plan[0], plan[1], plan[2], plan[5]];
  const good = load("fx.lastGood", null);
  if (good && plan.some((p) => p.version === good.version && p.mask === good.mask)) {
    return [plan.find((p) => p.version === good.version && p.mask === good.mask), ...plan.filter((p) => !(p.version === good.version && p.mask === good.mask))];
  }
  return plan;
}
