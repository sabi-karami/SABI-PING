// SABI PING Desktop — Firefox VPN (Mozilla's free "IP Protection" in the Firefox browser).
// Windows port of the Android engine (FxaAuthRepository, GuardianClient, ServerListClient, FoxyBox).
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
function jwtExp(tok) {
  try { const p = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); return +p.exp || 0; } catch { return 0; }
}

// ───── HTTP (direct first; through the running tunnel when one is up) ─────
async function call(method, url, { json = undefined, bearer = null, session = null, ua = CP_UA, timeout = 25 } = {}) {
  const body = json === undefined ? null : JSON.stringify(json);
  const headers = [["User-Agent", ua], ["Accept", "application/json"], ["Accept-Encoding", "identity"]];
  if (body !== null) headers.push(["Content-Type", "application/json"]);
  if (bearer) headers.push(["Authorization", "Bearer " + bearer]);
  if (session) headers.push(["Authorization", await hawk(method, url, session, body)]);
  let r;
  try { r = await http(method, url, { headers, body, proxy: true, timeout }); }
  catch (e) { throw new FxError("FX_REACH", String(e)); }
  let j = null; try { j = r.body ? JSON.parse(r.body) : {}; } catch { j = null; }
  return { status: r.status, j, text: r.body || "" };
}
function fxaFail(r) {
  if (r.status === 406 || r.status === 429 && !r.j) return new FxError("FX_BLOCKED", "HTTP " + r.status);
  const errno = r.j?.errno ?? null;
  return new FxError("FX_API", r.j?.message || "HTTP " + r.status, errno, { status: r.status, email: r.j?.email, verificationMethod: r.j?.verificationMethod });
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
  }
  throw last;
}
function storeTokens(a, t) {
  a.accessToken = t.access_token;
  if (t.refresh_token) a.refreshToken = t.refresh_token;
  a.atExp = Math.floor(Date.now() / 1000) + (+t.expires_in > 0 ? +t.expires_in : 86400);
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
  /** Step 2: the 6-digit code Mozilla emailed, or the authenticator (TOTP) code. */
  async verify(code) {
    const a = get(); if (!a?.session) throw new FxError("FX_NO_SESSION");
    const digits = toEn(code).replace(/[\s-]/g, "");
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
    return a;
  },
  async accessToken(force = false) {
    const a = get(); if (!a) throw new FxError("NEEDS_LOGIN");
    const now = Math.floor(Date.now() / 1000);
    if (!force && a.accessToken && a.atExp > now + 300) return a.accessToken;
    if (a.refreshToken) {
      for (const url of [OAUTH, OAUTH_ALT]) {
        const r = await call("POST", url, { json: { client_id: CLIENT_ID, grant_type: "refresh_token", refresh_token: a.refreshToken, scope: SCOPE } });
        if (r.status === 200 && r.j?.access_token) return storeTokens(a, r.j).accessToken;
        const e = fxaFail(r);
        if (r.status === 400 && (e.errno === 108 || /invalid_grant|invalid token/i.test(e.message))) { firefox.forget(); throw new FxError("NEEDS_LOGIN", "refresh token revoked"); }
        if (url === OAUTH_ALT) throw e;
      }
    }
    if (a.session) return storeTokens(a, await oauthFromSession(a.session)).accessToken;
    throw new FxError("NEEDS_LOGIN");
  },
  /** Guardian proxy pass (the Bearer the edge wants). Cached until 10 min before it expires. */
  async pass({ force = false } = {}) {
    const a = get(); if (!a) throw new FxError("NEEDS_LOGIN");
    const now = Math.floor(Date.now() / 1000);
    if (!force && a.pass && a.passExp > now + 600) return a.pass;
    let at = await firefox.accessToken();
    for (let round = 0; round < 3; round++) {
      const r = await call("GET", GUARDIAN + "/token", { bearer: at });
      if (r.status === 200 && r.j?.token) {
        a.pass = r.j.token; a.passExp = +r.j.expires_at > 0 ? +r.j.expires_at : jwtExp(r.j.token) || now + 3600; put(a);
        return a.pass;
      }
      if (r.status === 401 || r.status === 403) {
        // First use on this account: activate IP Protection, then retry with a fresh access token.
        if (round === 0) await call("POST", GUARDIAN + "/activate", { bearer: at }).catch(() => {});
        else at = await firefox.accessToken(true);
        continue;
      }
      if (r.status === 429) throw new FxError("FX_QUOTA", "quota or rate limit");
      if (r.status === 406) throw new FxError("FX_BLOCKED", "HTTP 406");
      throw new FxError("FX_PASS", "HTTP " + r.status);
    }
    throw new FxError("FX_PASS", "token rejected");
  },
  passValid: () => { const a = get(); return !!a?.pass && a.passExp > Date.now() / 1000 + 120; },
  passExp: () => get()?.passExp || 0,
  /** Monthly quota from Guardian (bytes), when Mozilla reports it. */
  async status() {
    const at = await firefox.accessToken();
    const r = await call("GET", GUARDIAN + "/status", { bearer: at });
    if (r.status !== 200 || !r.j) return null;
    const j = r.j, q = j.quota || j;
    const num = (...k) => { for (const x of k) if (q[x] != null && +q[x] >= 0) return +q[x]; return null; };
    const st = { max: num("max_bytes", "maxBytes", "quota_limit", "limit"), left: num("remaining_bytes", "quota_remaining", "remaining"), raw: j, at: Date.now() };
    const a = get(); if (a) { a.quota = st; put(a); }
    return st;
  },
  forget() { save(KEY, null); },
  async logout() {
    const a = get();
    if (a?.session) await call("POST", FXA + "/session/destroy", { json: {}, session: a.session, timeout: 10 }).catch(() => {});
    firefox.forget();
  },

  // ───── server list (Remote Settings `main/vpn-serverlist`, like Firefox) ─────
  async countries(force = false) {
    const c = load("fx.list", null);
    if (!force && c && Date.now() - c.at < 6 * 3600e3 && c.list?.length) return c.list;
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
        const prev = by.get(cc); if (prev) prev.servers.push(...servers); else by.set(cc, { cc, name: rec.name || cc, servers });
      }
      const list = [...by.values()];
      if (!list.length) throw new FxError("FX_LIST", "empty");
      save("fx.list", { at: Date.now(), list });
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
    return [good, ...plan.filter((p) => !(p.version === good.version && p.mask === good.mask))];
  }
  return plan;
}
