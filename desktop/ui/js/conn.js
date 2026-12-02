// SABI PING Desktop — connection controller (VpnController + AutoConnector of the Android app).
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { invoke, hasBackend, load, save, sleep, fa, http } from "./core.js";
import { ENGINE, engineName, AUTO_ORDER, WARP_ENDPOINTS, errText } from "./data.js";
import { warp, windscribe, geph } from "./accounts.js";
import { servers, xsel, ccOf, healthy, pingAll, fetchFree, pushRecent } from "./servers.js";
import { fluxFilter, applyClean } from "./flux.js";
import { firefox, fxServers, fxOutbound, fxPlan } from "./firefox.js";

// ───── preferences ─────
const DEF = {
  mode: "tun", autoconnect: false, autostart: false, reconnect: true, killSwitch: false,
  lanShare: false, lanPort: 10810, bypassIran: true, directDomains: [], blockQuic: false, bypassApps: [],
  battery: "balanced", memory: true,
};
export const P = () => ({ ...DEF, ...load("prefs", {}) });
export const setP = (patch) => { save("prefs", { ...load("prefs", {}), ...patch }); emit(); };
export const EP = (k, d = {}) => ({ ...d, ...load("eng." + k, {}) });
export const setEP = (k, patch) => { save("eng." + k, { ...load("eng." + k, {}), ...patch }); emit(); };

export const engineSel = () => load("engine", "auto");
export const setEngine = (id) => { save("engine", id); emit(); };
export const autoOrder = () => { const o = load("auto.order", AUTO_ORDER).filter((x) => ENGINE[x]); for (const x of AUTO_ORDER) if (!o.includes(x)) o.push(x); return o; };
export const autoOn = () => ({ ...Object.fromEntries(AUTO_ORDER.map((x) => [x, true])), ...load("auto.on", {}) });

// engine binaries shipped in this build
export const present = { tor: true, psiphon: true, geph: true };
export async function detectEngines() {
  if (!hasBackend) return;
  for (const n of ["tor", "psiphon", "geph"]) present[n] = await invoke("engine_present", { name: n }).catch(() => false);
  emit();
}
/** Why an engine can't run here (null = available). */
export function unavailable(id) {
  if (ENGINE[id]?.android) return "ANDROID_ONLY";
  if (id === "firefox" && !firefox.signedIn()) return "NEEDS_LOGIN";
  if (id === "windscribe" && !windscribe.get()) return "NEEDS_LOGIN";
  if (id === "geph" && (!present.geph || !geph.get())) return present.geph ? "NO_GEPH" : "NO_ENGINE";
  if (id === "tor" && !present.tor) return "NO_ENGINE";
  if ((id === "psiphon" || id === "psiwarp") && !present.psiphon) return "NO_ENGINE";
  return null;
}

// ───── state ─────
export const C = {
  state: "off", engine: null, step: "", stepT0: 0, since: 0, error: "", errorCode: "", ping: null,
  ip: null, cc: null, city: "", isp: "", mode: "tun", label: "", torProgress: 0, tries: [],
};
const fns = new Set();
export const onConn = (f) => (fns.add(f), () => fns.delete(f));
function emit() { fns.forEach((f) => { try { f(C); } catch (e) { console.error(e); } }); }
export const emitConn = emit;
let gen = 0;
const step = (s) => { C.step = s; emit(); };

/** Where we will go, for the location card. */
export function locLabel(eng = engineSel()) {
  if (eng === "xray" || eng === "auto") {
    const s = xsel();
    if (s.kind === "server") { const sv = servers().find((x) => x.id === s.id); if (sv) return { cc: ccOf(sv), text: sv.name }; }
    if (s.kind === "cc") return { cc: s.cc, text: null };
    return { cc: "", text: "مکان هوشمند", smart: true };
  }
  if (eng === "windscribe") { const id = EP("ws").loc; const l = windscribe.locations().find((x) => x.id === id); return l ? { cc: l.cc, text: l.city + (l.nick ? " · " + l.nick : "") } : { cc: "", text: "سریع‌ترین مکان رایگان", smart: true }; }
  if (eng === "geph") { const x = EP("geph").exit; return x?.cc ? { cc: x.cc, text: x.city || null } : { cc: "", text: "مکان هوشمند", smart: true }; }
  if (eng === "psiphon" || eng === "psiwarp") { const r = EP("pow").region; return r ? { cc: r, text: null } : { cc: "", text: "مکان هوشمند", smart: true }; }
  if (eng === "firefox") { const cc = EP("fx").cc; return cc ? { cc, text: null } : { cc: "", text: "مکان پیشنهادی موزیلا", smart: true }; }
  if (eng === "direct") return { cc: "IR", text: "بدون سرور · IP خودتان" };
  if (eng === "tor") return { cc: "", text: "شبکه‌ی Tor (تصادفی)", smart: true };
  if (eng === "warp") return { cc: "", text: "نزدیک‌ترین دیتاسنتر کلودفلر", smart: true };
  return { cc: "", text: "مکان هوشمند", smart: true };
}

function common() {
  const p = P();
  return {
    mode: p.mode, bypassIran: p.bypassIran, bypassApps: p.bypassApps, directDomains: p.directDomains,
    lanShare: p.lanShare, lanPort: +p.lanPort || 10810, blockQuic: p.blockQuic,
    outbounds: [], torTransport: "", customBridges: "", wg: null, directPreset: "", udpNoise: false, gephConfig: null, psiphonRegion: "",
  };
}

async function xrayOutbounds(onStep) {
  let all = servers();
  if (!all.length) { onStep("دریافت کانفیگ رایگان"); await fetchFree(); all = servers(); }
  if (!all.length) throw "NO_SERVERS";
  const sel = xsel();
  if (sel.kind === "server") { const s = all.find((x) => x.id === sel.id); if (s) { C.label = s.name; return applyClean([s.outbound], await networkKey()); } }
  let pool = sel.kind === "cc" ? all.filter((s) => ccOf(s) === sel.cc) : all;
  if (!pool.length) pool = all;
  if (sel.kind !== "cc") pool = fluxFilter(pool);
  const fresh = pool.filter((s) => s.ping > 0 && s.tested > Date.now() - 20 * 60e3);
  if (fresh.length < 3) {
    onStep("آزمایش سرورها");
    await pingAll(pool, (d, t) => onStep(`آزمایش سرورها ${fa(d)}/${fa(t)}`));
    const ids = new Set(pool.map((s) => s.id)); pool = servers().filter((s) => ids.has(s.id));
  }
  const good = healthy(pool).slice(0, +EP("xray", { top: 8 }).top || 8);
  if (!good.length) throw "NO_SERVERS";
  C.label = good[0].name;
  return applyClean(good.map((s) => s.outbound), await networkKey());
}

/** One or more start requests to try for an engine. */
async function buildReqs(eng, onStep) {
  const base = common();
  switch (eng) {
    case "xray": return [{ ...base, engine: "xray", outbounds: await xrayOutbounds(onStep) }];
    case "direct": { const d = EP("direct", { preset: "auto", udpNoise: false }); return [{ ...base, engine: "direct", directPreset: d.preset, udpNoise: !!d.udpNoise }]; }
    case "warp": case "psiwarp": {
      onStep("حساب WARP"); await warp.ensure();
      const p = EP("pow", { endpoint: "auto", region: "" });
      const eps = p.endpoint !== "auto" ? [p.endpoint] : [...new Set([load("warp.okEp", WARP_ENDPOINTS[0]), ...WARP_ENDPOINTS.slice(0, 3)])];
      return eps.map((ep) => ({ ...base, engine: eng === "warp" ? "wireguard" : "psiphon", wg: warp.spec(ep), psiphonRegion: eng === "psiwarp" ? p.region : "", _ep: ep }));
    }
    case "psiphon": return [{ ...base, engine: "psiphon", psiphonRegion: EP("pow", { region: "" }).region }];
    case "tor": {
      const t = EP("tor", { transport: "webtunnel", custom: "" });
      if (t.transport === "webtunnel") { const txt = await fetch("assets/tor/bridges-webtunnel.txt").then((r) => r.text()).catch(() => ""); return [{ ...base, engine: "tor", torTransport: "custom", customBridges: txt }, { ...base, engine: "tor", torTransport: "snowflake" }]; }
      return [{ ...base, engine: "tor", torTransport: t.transport, customBridges: t.custom || "" }];
    }
    case "windscribe": {
      onStep("دریافت تنظیمات Windscribe");
      const w = EP("ws", { loc: null, junk: true });
      const { spec, loc } = await windscribe.spec(w.loc, w.junk);
      C.label = loc.city;
      return [{ ...base, engine: "wireguard", wg: spec }];
    }
    case "geph": { if (!geph.get()) throw "NO_GEPH"; return [{ ...base, engine: "geph", gephConfig: geph.config(EP("geph").exit?.cc ? { country: EP("geph").exit.cc, city: EP("geph").exit.city || "" } : null) }]; }
    case "firefox": {
      if (!firefox.signedIn()) throw "NEEDS_LOGIN";
      const f = EP("fx", { cc: "", protocol: "auto", antiFilter: "auto" });
      onStep("دریافت مجوز Firefox VPN");
      let pass;
      try { pass = await firefox.pass(); }
      catch (e) { if (e?.code === "NEEDS_LOGIN") throw "NEEDS_LOGIN"; if (firefox.passValid()) pass = firefox.get().pass; else throw (e?.code || "FX_PASS") + ":" + (e?.message || ""); }
      onStep("یافتن سرور موزیلا");
      const list = await fxServers(f.cc);
      C.label = f.cc ? "" : "مکان پیشنهادی موزیلا";
      const reqs = [];
      for (const step of fxPlan(f.protocol, f.antiFilter)) {
        // One edge per attempt; the balancer gets the other edges as backups.
        reqs.push({ ...base, engine: "xray", outbounds: list.map((s) => fxOutbound(s, pass, step)), _fx: step });
      }
      return reqs;
    }
  }
  throw "NO_ENGINE";
}

export async function networkKey() {
  if (!C.ip) await lookupIp().catch(() => {});
  const ip = C.ip || ""; if (!ip) return null;
  return ip.includes(":") ? ip.split(":").slice(0, 3).join(":") : ip.split(".").slice(0, 3).join(".");
}

let ticker = null;
function startTicker() { clearInterval(ticker); ticker = setInterval(() => { if (C.state === "connecting") emit(); }, 1000); }

/** Connect with the chosen engine (or Auto). */
export async function connect({ only = null } = {}) {
  if (C.state === "connecting" || C.state === "on") return;
  if (!hasBackend) { C.state = "error"; C.error = errText("NO_BACKEND"); emit(); return; }
  const my = ++gen;
  Object.assign(C, { state: "connecting", error: "", errorCode: "", ping: null, mode: P().mode, tries: [], label: "" });
  invoke("block_proxy", { on: false }).catch(() => {});
  startTicker();
  const chosen = only || engineSel();
  let list = chosen === "auto" ? autoOrder().filter((x) => autoOn()[x] && !unavailable(x)) : [chosen];
  let nk = null;
  if (chosen === "auto" && P().memory) {
    step("شناسایی شبکه"); nk = await networkKey();
    const m = nk && load("netmem", {})[nk];
    if (m && list.includes(m)) list = [m, ...list.filter((x) => x !== m)];
  }
  if (!list.length) list = ["warp"];
  let last = null;
  for (const eng of list) {
    if (my !== gen) return;
    C.engine = eng; C.stepT0 = Date.now(); C.torProgress = 0; C.autoIndex = list.indexOf(eng) + 1; C.autoTotal = list.length;
    const why = unavailable(eng);
    if (why) { last = why; C.tries.push({ eng, err: why }); continue; }
    try {
      const reqs = await buildReqs(eng, (s) => my === gen && step(s));
      for (let i = 0; i < reqs.length; i++) {
        if (my !== gen) return;
        const req = { ...reqs[i] }; const ep = req._ep; delete req._ep; const fx = req._fx; delete req._fx;
        if (fx) step(`Firefox VPN · HTTP/${fx.version === 2 ? "2" : "1.1"}${fx.mask === "none" ? "" : " · ضدفیلتر"}`);
        try {
          if (!fx) step(eng === "tor" ? "اتصال به شبکه‌ی Tor" : eng === "psiphon" || eng === "psiwarp" ? "یافتن تونل Psiphon" : eng === "geph" ? "اتصال به Geph" : "راه‌اندازی موتور");
          const poll = setInterval(async () => {
            const st = await invoke("status").catch(() => null);
            if (st && my === gen && C.state === "connecting") { if (st.torProgress) { C.torProgress = st.torProgress; step(`اتصال به شبکه‌ی Tor · ${fa(st.torProgress)}٪`); } }
          }, 1500);
          try { await invoke("start", { req }); } finally { clearInterval(poll); }
          if (my !== gen) return;
          step("بررسی اینترنت");
          let ms = null;
          for (let k = 0; k < 4 && !ms; k++) { ms = await invoke("probe").catch(() => null); if (!ms) await sleep(900); if (my !== gen) return; }
          if (!ms) throw "PROBE_FAILED";
          if (ep) save("warp.okEp", ep);
          if (fx) save("fx.lastGood", fx);
          return onUp(eng, ms, nk, chosen);
        } catch (e) {
          if (my !== gen) return;
          last = e; await invoke("stop").catch(() => {});
          if (String(e) === "NEED_ADMIN") throw e;
          if (i < reqs.length - 1) await sleep(300);
        }
      }
      C.tries.push({ eng, err: String(last) });
    } catch (e) {
      if (my !== gen) return;
      last = e; C.tries.push({ eng, err: String(e) });
      await invoke("stop").catch(() => {});
      if (String(e) === "NEED_ADMIN") break;
    }
  }
  if (my !== gen) return;
  clearInterval(ticker);
  Object.assign(C, { state: "error", errorCode: String(last || "").split(":")[0], error: errText(last || "PROBE_FAILED") });
  emit();
}

function onUp(eng, ms, nk, chosen) {
  clearInterval(ticker);
  Object.assign(C, { state: "on", engine: eng, since: Date.now(), ping: ms, step: "" });
  if (chosen === "auto" && nk) { const m = load("netmem", {}); m[nk] = eng; save("netmem", m); }
  save("conn.active", eng);
  const ll = locLabel(eng);
  pushRecent({ engine: eng, key: eng === "xray" ? JSON.stringify(xsel()) : eng === "windscribe" ? EP("ws").loc || "" : eng === "geph" ? JSON.stringify(EP("geph").exit || null) : eng === "psiphon" ? EP("pow").region : eng === "firefox" ? EP("fx").cc || "" : "", cc: ll.cc, name: C.label || ll.text || "" });
  emit();
  C.ip = null; C.cc = null;
  setTimeout(() => lookupIp().catch(() => {}), 600);
  startMonitor();
  if (eng === "firefox") fxRenew();
}

// Firefox VPN: the Guardian pass expires; fetch the next one through the live tunnel, then restart on it.
let fxT = null;
function fxRenew() {
  clearTimeout(fxT);
  const ms = Math.max(60e3, firefox.passExp() * 1000 - Date.now() - 5 * 60e3);
  fxT = setTimeout(async () => {
    if (C.state !== "on" || C.engine !== "firefox") return;
    try { await firefox.pass({ force: true }); }
    catch {
      // The old pass is gone too: reconnect from scratch (the pass is then fetched directly).
      if (!firefox.passValid() && C.state === "on" && C.engine === "firefox") { await disconnect(false); return connect({ only: "firefox" }); }
      return fxRenew();
    }
    if (C.state !== "on" || C.engine !== "firefox") return;
    await disconnect(false); connect({ only: "firefox" });
  }, Math.min(ms, 2 ** 31 - 1));
}

/** Stop (user = true when the user asked). */
export async function disconnect(user = true) {
  gen++;
  clearInterval(ticker); stopMonitor(); clearTimeout(fxT);
  const was = C.state;
  C.state = "disconnecting"; emit();
  await invoke("stop").catch(() => {});
  if (user) invoke("block_proxy", { on: false }).catch(() => {});
  Object.assign(C, { state: "off", since: 0, ping: null, step: "", error: "", errorCode: "", engine: was === "on" || was === "connecting" ? C.engine : null });
  C.ip = null; C.cc = null; emit();
  setTimeout(() => lookupIp().catch(() => {}), 500);
}
export const toggle = () => (C.state === "on" || C.state === "connecting" ? disconnect(true) : connect());

// ───── monitor ─────
let mon = null, probeT = null, weekT = null, fails = 0;
const pollMs = () => ({ balanced: 2000, low: 4000, ultra: 8000 }[P().battery] || 2000);
function startMonitor() {
  stopMonitor(); fails = 0;
  mon = setInterval(async () => {
    if (C.state !== "on") return;
    const st = await invoke("status").catch(() => null);
    if (st && !st.running) dropped(st.error || "ENGINE_EXITED");
  }, pollMs());
  probeT = setInterval(async () => {
    if (C.state !== "on") return;
    const ms = await invoke("probe").catch(() => null);
    if (ms) { fails = 0; C.ping = ms; emit(); } else if (++fails >= 3) dropped("PROBE_FAILED");
  }, Math.max(30000, pollMs() * 10));
  weekT = setInterval(() => { if (C.state === "on") addWeek(5); }, 5000);
}
function stopMonitor() { clearInterval(mon); clearInterval(probeT); clearInterval(weekT); }
async function dropped(err) {
  stopMonitor();
  const eng = C.engine;
  await invoke("stop").catch(() => {});
  if (P().killSwitch) await invoke("block_proxy", { on: true }).catch(() => {});
  if (P().reconnect) {
    Object.assign(C, { state: "off" }); emit();
    await sleep(1200);
    return connect({ only: engineSel() === "auto" ? null : eng });
  }
  Object.assign(C, { state: "error", errorCode: String(err).split(":")[0], error: errText(err) }); emit();
}

// ───── weekly protection (seconds per day) ─────
const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
function addWeek(sec) { const w = load("week", {}); const k = dayKey(); w[k] = (w[k] || 0) + sec; const keep = new Set(last7().map((x) => x.key)); for (const x of Object.keys(w)) if (!keep.has(x)) delete w[x]; save("week", w); }
export function last7() { const w = load("week", {}); const out = []; for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const key = dayKey(d); out.push({ key, sec: w[key] || 0, today: i === 0, d }); } return out; }

// ───── public IP ─────
export async function lookupIp() {
  const viaProxy = C.state === "on" && C.mode === "proxy";
  try {
    const r = await http("GET", "https://api.db-ip.com/v2/free/self", { proxy: viaProxy, timeout: 10 });
    const j = JSON.parse(r.body);
    if (!j.ipAddress) throw 0;
    Object.assign(C, { ip: j.ipAddress, cc: String(j.countryCode || "").toUpperCase(), city: j.city || j.stateProv || "" });
  } catch {
    const r = await http("GET", "https://www.cloudflare.com/cdn-cgi/trace", { proxy: viaProxy, timeout: 10 });
    const kv = Object.fromEntries(String(r.body).split("\n").map((l) => l.split("=")));
    Object.assign(C, { ip: kv.ip || null, cc: String(kv.loc || "").toUpperCase(), city: "" });
  }
  emit();
  return C.ip;
}

/** On launch: adopt a running engine, auto-connect if asked. */
export async function bootConn() {
  if (!hasBackend) { lookupIp().catch(() => {}); return; }
  await detectEngines();
  invoke("block_proxy", { on: false }).catch(() => {});
  const st = await invoke("status").catch(() => null);
  if (st && st.running) {
    const act = load("conn.active", null);
    const eng = st.engine === "wireguard" ? (act === "windscribe" || act === "warp" ? act : engineSel() === "windscribe" ? "windscribe" : "warp")
      : st.engine === "xray" && act === "firefox" ? "firefox" : st.engine;
    Object.assign(C, { state: "on", engine: eng, mode: st.mode, since: (st.since || 0) * 1000 || Date.now() });
    emit(); startMonitor(); lookupIp().catch(() => {});
    if (eng === "firefox") fxRenew();
    return;
  }
  lookupIp().catch(() => {});
  const startup = await invoke("launched_at_startup").catch(() => false);
  if (P().autoconnect || (startup && P().autostart)) setTimeout(() => connect(), 400);
}
export { engineName };
