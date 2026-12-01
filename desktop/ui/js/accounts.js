// SABI PING Desktop — account-based engines: Cloudflare WARP, Windscribe, Geph.
// Ported from the Android app (WarpRegistration, WindscribeApi.kt, GephAccount.kt). © 2026 Saheb Karami — AGPL-3.0-or-later
import { invoke, http, load, save, sha256Hex, sha256Bytes, b64ToBytes, randHex, uuid, sleep, toEn } from "./core.js";
import { gephConfig } from "./data.js";

// ──────────────────────────────── WARP ────────────────────────────────
export const warp = {
  get: () => load("warp", null),
  clear: () => save("warp", null),
  async register() {
    const kp = await invoke("wg_keypair");
    const body = JSON.stringify({
      key: kp.publicKey, install_id: "", fcm_token: "", tos: new Date().toISOString(), model: "PC",
      serial_number: randHex(8), os_version: "", key_type: "curve25519", tunnel_type: "wireguard", locale: "en_US",
    });
    const r = await http("POST", "https://api.cloudflareclient.com/v0a4471/reg", {
      headers: [["CF-Client-Version", "a-6.35-4471"], ["User-Agent", "WARP for Android"], ["Content-Type", "application/json; charset=UTF-8"]],
      body, resolve: ["104.16.24.84", "104.16.192.82"], proxy: true, timeout: 25,
    });
    let j; try { j = JSON.parse(r.body); } catch { throw "WARP: پاسخ نامعتبر (" + r.status + ")"; }
    const c = j.config;
    if (!c || !c.peers || !c.peers[0]) throw "WARP: ثبت انجام نشد (" + r.status + ")";
    let reserved = [];
    try { reserved = [...b64ToBytes(c.client_id)].slice(0, 3); } catch {}
    const a = c.interface?.addresses || {};
    const acc = {
      privateKey: kp.privateKey, peerPublicKey: c.peers[0].public_key,
      addresses: [a.v4 && a.v4 + "/32", a.v6 && a.v6 + "/128"].filter(Boolean),
      reserved, id: j.id, token: j.token, license: j.account?.license || "", created: Date.now(), source: "warp",
    };
    save("warp", acc);
    return acc;
  },
  async ensure() { return warp.get() || (await warp.register()); },
  spec(endpoint) {
    const a = warp.get(); if (!a) return null;
    return { privateKey: a.privateKey, addresses: a.addresses, peerPublicKey: a.peerPublicKey, presharedKey: a.presharedKey || "", endpoint: a.endpoint || endpoint || "162.159.192.1:2408", reserved: a.reserved || [], mtu: a.mtu || 1280, junk: false, keepAlive: 25 };
  },
};

/** Parse a WireGuard / WARP .conf into a WgSpec (AmneziaWG extras are ignored). */
export function parseWgConf(text) {
  const kv = {}; let sec = "";
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/[#;].*$/, "").trim(); if (!line) continue;
    const m = line.match(/^\[(\w+)\]$/); if (m) { sec = m[1].toLowerCase(); continue; }
    const i = line.indexOf("="); if (i < 0) continue;
    const k = sec + "." + line.slice(0, i).trim().toLowerCase(); const v = line.slice(i + 1).trim();
    if (!(k in kv)) kv[k] = v;
  }
  const pk = kv["interface.privatekey"], pub = kv["peer.publickey"], ep = kv["peer.endpoint"];
  if (!pk || !pub || !ep) return null;
  let reserved = [];
  if (kv["peer.reserved"] || kv["interface.reserved"]) {
    const r = kv["peer.reserved"] || kv["interface.reserved"];
    reserved = /^[\d,\s]+$/.test(r) ? r.split(/[,\s]+/).filter(Boolean).map(Number).slice(0, 3) : [...b64ToBytes(r)].slice(0, 3);
  }
  return {
    privateKey: pk, peerPublicKey: pub, presharedKey: kv["peer.presharedkey"] || "", endpoint: ep,
    addresses: (kv["interface.address"] || "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => (s.includes("/") ? s : s.includes(":") ? s + "/128" : s + "/32")),
    reserved, mtu: +(kv["interface.mtu"] || 1280), junk: false, keepAlive: +(kv["peer.persistentkeepalive"] || 25),
  };
}

// ──────────────────────────────── Windscribe ────────────────────────────────
const WS = {
  PLATFORM: "android", APP_VERSION: "4.4", SESSION_TYPE_ID: "4",
  SECRET: "952b4412f002315aa50751032fcaab03", SIG: "if_you_copy_this_you_might_die_a_painful_death",
  ROUTES: [{ domain: "windscribe.com" }, { domain: "totallyacdn.com" }, ...["www.esquire.com", "cdn.yelp.com", "pypi.org"].map((f) => ({ domain: "pizdets.ca", front: f }))],
};
const wsErrors = {
  1340: "این حساب تأیید دومرحله‌ای دارد؛ کد ۶ رقمی را وارد کنید.", 1341: "کد تأیید دومرحله‌ای درست نیست.",
  708: "پاسخ کپچا درست نبود؛ کپچای تازه را حل کنید.", 707: "Windscribe موقتاً درخواست‌ها را محدود کرده؛ چند دقیقه بعد دوباره امتحان کنید.",
  703: "تلاش ناموفق زیاد بود؛ کمی صبر کنید و دوباره وارد شوید.", 701: "نشست Windscribe منقضی شده؛ دوباره وارد شوید.",
  502: "نام کاربری یا رمز عبور معتبر نیست (طول یا قالب).", 1700: "حساب Windscribe منقضی یا مسدود شده است.",
  1313: "سقف کلیدهای WireGuard حساب پر شده است.", 1310: "Windscribe نتوانست کانفیگ WireGuard بسازد؛ دوباره امتحان کنید.",
  1311: "Windscribe نتوانست کانفیگ WireGuard بسازد؛ دوباره امتحان کنید.", 1312: "Windscribe نتوانست کانفیگ WireGuard بسازد؛ دوباره امتحان کنید.",
};
export class WsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
export function wsErrorFa(code, message) {
  if (wsErrors[code]) return wsErrors[code];
  if (/credentials|password/i.test(message || "")) return "نام کاربری یا رمز عبور اشتباه است.";
  return message ? "خطای Windscribe: " + String(message).slice(0, 140) : "خطای Windscribe (کد " + code + ")";
}
const formEnc = (pairs) => pairs.map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");

async function wsCall(method, path, params = [], { kind = "api", signed = true, bearer = null, raw = false } = {}) {
  const own = params.filter(([, v]) => v !== "" && v != null);
  let lastErr = null;
  for (const route of WS.ROUTES) {
    const t = String(Math.floor(Date.now() / 1000));
    const all = signed ? [...own, ["platform", WS.PLATFORM], ["app_version", WS.APP_VERSION], ["time", t], ["client_auth_hash", await invoke("md5_hex", { text: WS.SECRET + t })]] : own;
    const q = formEnc(all);
    const host = route.front || `${kind}.${route.domain}`;
    const hasBody = method === "POST" || method === "PUT";
    const url = `https://${host}/${path}` + (!hasBody && q ? "?" + q : "");
    const headers = [["User-Agent", `Windscribe/${WS.APP_VERSION} (${WS.PLATFORM})`]];
    if (route.front) headers.push(["Host", `${kind}.${route.domain}`]);
    if (hasBody) headers.push(["Content-Type", "application/x-www-form-urlencoded"]);
    if (bearer) headers.push(["Authorization", "Bearer " + bearer]);
    let r;
    try { r = await http(method, url, { headers, body: hasBody ? q : null, proxy: true, timeout: 20 }); }
    catch (e) { lastErr = e; continue; }
    if (r.status >= 500) continue;
    let o; try { o = JSON.parse(String(r.body).trim()); } catch { continue; }
    if (raw) return o;
    if (o.errorCode != null) throw new WsError(+o.errorCode, o.errorMessage || o.errorDescription || "");
    if (o.data == null) continue;
    return o.data;
  }
  throw new WsError(0, "به Windscribe دسترسی نشد؛ اینترنت را بررسی کنید یا اول با موتور دیگری وصل شوید." + (lastErr ? " (" + String(lastErr).slice(0, 60) + ")" : ""));
}
function decodeCaptcha(rawArt) {
  const t = String(rawArt || "").trim();
  if (!t || !/^[A-Za-z0-9+/]+={0,2}$/.test(t.replace(/\s/g, ""))) return rawArt;
  try { const s = new TextDecoder().decode(b64ToBytes(t.replace(/\s/g, ""))); return s.includes("\n") ? s : rawArt; } catch { return rawArt; }
}
function deriveNothing() {}

export const windscribe = {
  get: () => load("ws", null),
  locations: () => load("ws.locs", []),
  /** Step 1: a login token, with an ASCII captcha when Windscribe wants one. */
  async authToken(username) {
    const d = await wsCall("POST", "AuthToken/login", [["username", username.trim()], ["captcha_type", "ascii"]]);
    const c = d.captcha || null;
    return { token: d.token || "", captcha: c && c.ascii_art ? decodeCaptcha(c.ascii_art) : null, puzzle: !!(c && !c.ascii_art && c.background) };
  },
  /** Step 2: the session. Throws WsError(1340) when a 2FA code is needed. */
  async login(username, password, code2fa, token, captcha) {
    const p = [["username", username.trim()], ["password", password], ["2fa_code", (code2fa || "").trim()], ["session_type_id", WS.SESSION_TYPE_ID]];
    if (token) { p.push(["secure_token", token], ["secure_token_sig", await sha256Hex(token + WS.SIG)], ["captcha_solution", (captcha || "").trim()]); }
    const s = await wsCall("POST", "Session", p);
    const prev = windscribe.get();
    const kp = prev?.privateKey ? { privateKey: prev.privateKey, publicKey: prev.publicKey } : await invoke("wg_keypair");
    const acc = {
      token: s.session_auth_hash, username: s.username || username.trim(), premium: +s.is_premium === 1,
      used: +s.traffic_used || 0, max: +s.traffic_max || 0, locHash: s.loc_hash || "",
      deviceId: prev?.deviceId || uuid(), privateKey: kp.privateKey, publicKey: kp.publicKey, psk: "", allowed: "",
    };
    save("ws", acc);
    await windscribe.refreshList().catch(() => {});
    return acc;
  },
  async refreshSession() {
    const a = windscribe.get(); if (!a) return null;
    const s = await wsCall("GET", "Session", [], { bearer: a.token });
    Object.assign(a, { used: +s.traffic_used || 0, max: +s.traffic_max || 0, premium: +s.is_premium === 1, locHash: s.loc_hash || a.locHash });
    save("ws", a); return a;
  },
  async refreshList() {
    const a = windscribe.get(); if (!a) return [];
    const body = await wsCall("GET", `serverlist/mob-v2/${a.premium ? 1 : 0}/${a.locHash || "0"}`, [], { kind: "assets", signed: false, raw: true });
    const out = [];
    for (const loc of body.data || []) {
      if (!a.premium && +loc.premium_only) continue;
      if ("status" in loc && +loc.status !== 1) continue;
      for (const g of loc.groups || []) {
        if (!a.premium && +g.pro) continue;
        const key = g.wg_pubkey; if (!key || key.length < 40) continue;
        const nodes = (g.nodes || []).filter((n) => n.ip3 && n.hostname).map((n) => ({ host: n.hostname, ip3: n.ip3, health: +n.health || 0 }));
        if (!nodes.length) continue;
        nodes.sort((x, y) => x.health - y.health);
        out.push({ id: "ws-" + g.id, cc: String(loc.country_code || "").toUpperCase(), region: loc.name || "", city: g.city || "", nick: g.nick || "", key, nodes });
      }
    }
    save("ws.locs", out);
    return out;
  },
  async logout() {
    const a = windscribe.get();
    if (a) wsCall("DELETE", "Session", [], { bearer: a.token }).catch(() => {});
    save("ws", null); save("ws.locs", []);
  },
  /** WireGuard spec for one free location (WgConfigs/init once, then WgConfigs/connect). */
  async spec(locId, junk) {
    const a = windscribe.get(); if (!a) throw "NEEDS_LOGIN";
    let locs = windscribe.locations(); if (!locs.length) locs = await windscribe.refreshList();
    const loc = locs.find((l) => l.id === locId) || locs[0];
    if (!loc) throw "Windscribe: مکان رایگانی پیدا نشد";
    const init = async (force) => {
      const d = await wsCall("POST", "WgConfigs/init", [["wg_pubkey", a.publicKey], ["device_id", a.deviceId], ["force_init", force ? "1" : ""]], { bearer: a.token });
      a.psk = d.config?.PresharedKey || ""; a.allowed = d.config?.AllowedIPs || "0.0.0.0/0"; save("ws", a);
    };
    if (!a.psk) await init(false);
    const node = loc.nodes[0];
    let c;
    try { c = await wsCall("POST", "WgConfigs/connect", [["wg_pubkey", a.publicKey], ["hostname", node.host], ["device_id", a.deviceId]], { bearer: a.token }); }
    catch (e) {
      if (e instanceof WsError && [1310, 1311, 1312].includes(e.code)) { await init(true); c = await wsCall("POST", "WgConfigs/connect", [["wg_pubkey", a.publicKey], ["hostname", node.host], ["device_id", a.deviceId]], { bearer: a.token }); }
      else throw e;
    }
    const addr = String(c.config?.Address || "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => (s.includes("/") ? s : s + "/32"));
    if (!addr.length) throw "Windscribe: آدرس تونل داده نشد";
    return { spec: { privateKey: a.privateKey, addresses: addr, peerPublicKey: loc.key, presharedKey: a.psk, endpoint: `${node.ip3}:443`, reserved: [], mtu: 1280, junk: !!junk, keepAlive: 25 }, loc };
  },
};

// ──────────────────────────────── Geph ────────────────────────────────
const unwrap = (v) => {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    if ("Ok" in v) return v.Ok;
    if ("Err" in v) throw String(typeof v.Err === "string" ? v.Err : JSON.stringify(v.Err));
  }
  return v;
};
export const normalizeSecret = (s) => { const d = toEn(s).replace(/\D/g, ""); return d.length >= 16 && d.length <= 40 ? d : null; };
export const formatSecret = (s) => String(s || "").replace(/(\d{4})(?=\d)/g, "$1 ");

export const geph = {
  get: () => load("geph", null),
  exits: () => load("geph.exits", []),
  present: () => invoke("engine_present", { name: "geph" }).catch(() => false),
  setSecret(secret) { save("geph", { secret, created: Date.now() }); },
  logout() { save("geph", null); save("geph.exits", []); invoke("aux_stop", { tag: "geph-reg" }).catch(() => {}); },
  /** Free anonymous account: Geph's proof-of-work puzzle, run by a dry-run engine. */
  async register(onProgress, cancelled) {
    await invoke("geph_daemon", { config: gephConfig("", null) });
    try {
      const idx = unwrap(await invoke("geph_rpc", { daemon: true, method: "start_registration", params: [], timeoutMs: 30000 }));
      for (;;) {
        if (cancelled && cancelled()) throw "CANCELLED";
        await sleep(1500);
        const p = unwrap(await invoke("geph_rpc", { daemon: true, method: "poll_registration", params: [idx], timeoutMs: 10000 }));
        if (p && p.secret) { geph.setSecret(String(p.secret)); return String(p.secret); }
        onProgress && onProgress(+(p?.progress || 0));
      }
    } finally { invoke("aux_stop", { tag: "geph-reg" }).catch(() => {}); }
  },
  /** Exit list (net_status) and account info, through a dry-run engine with this account. */
  async refresh() {
    const a = geph.get(); if (!a) return null;
    await invoke("geph_daemon", { config: gephConfig(a.secret, null) });
    try {
      let ns = null;
      for (let i = 0; i < 8 && !ns; i++) {
        try { ns = unwrap(await invoke("geph_rpc", { daemon: true, method: "net_status", params: [], timeoutMs: 20000 })); } catch { await sleep(2000); }
      }
      const exits = [];
      for (const [key, tuple] of Object.entries(ns?.exits || {})) {
        const desc = tuple?.[1], meta = tuple?.[2];
        if (!desc || String(desc.country || "").length !== 2) continue;
        exits.push({ key, cc: String(desc.country).toUpperCase(), city: String(desc.city || "").trim(), load: +desc.load || 0, category: meta?.category || "core", levels: meta?.allowed_levels || [] });
      }
      if (exits.length) save("geph.exits", exits);
      let info = null;
      try { info = unwrap(await invoke("geph_rpc", { daemon: true, method: "broker_rpc", params: ["get_user_info_by_cred", [{ secret: a.secret }]], timeoutMs: 20000 })); } catch {}
      if (info) { a.info = info; save("geph", a); }
      return { exits, info };
    } finally { invoke("aux_stop", { tag: "geph-reg" }).catch(() => {}); }
  },
  config(exit) { const a = geph.get(); if (!a) throw "NO_GEPH"; return gephConfig(a.secret, exit); },
};
