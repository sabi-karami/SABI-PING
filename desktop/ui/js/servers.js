// SABI PING Desktop — servers, subscriptions, favourites, recents and health tests (like ServerRepository.kt).
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { invoke, load, save, fetchText, http, uuid, ccFromName, toast } from "./core.js";
import { parseLinks } from "./links.js";
import { FREE_SOURCES } from "./data.js";

const subsFns = new Set();
export const onServers = (f) => (subsFns.add(f), () => subsFns.delete(f));
const emit = () => subsFns.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

export const servers = () => load("servers", []);
export const setServers = (l) => { save("servers", l); emit(); };
export const subs = () => load("subs", []);
export const setSubs = (l) => { save("subs", l); emit(); };
export const geoCache = () => load("geo", {});

/** Country of a server: flag emoji in its name, then the geo cache. */
export function ccOf(s) { return s.cc || ccFromName(s.name) || geoCache()[s.host] || ""; }

/** Add parsed links (from text). Returns {added, total}. */
export function addFromText(text, subId = null) {
  const parsed = parseLinks(text);
  const cur = servers();
  const ids = new Set(cur.map((s) => s.id));
  let added = 0;
  for (const p of parsed) {
    if (ids.has(p.id)) continue;
    ids.add(p.id);
    cur.push({ ...p, sub: subId, ping: null, tested: 0, added: Date.now() });
    added++;
  }
  setServers(cur);
  if (added) geoLookup().catch(() => {});
  return { added, total: parsed.length };
}

export function removeServer(id) { setServers(servers().filter((s) => s.id !== id)); }
export function renameServer(id, name) { setServers(servers().map((s) => (s.id === id ? { ...s, name } : s))); }
export function clearServers(filter) { setServers(filter ? servers().filter((s) => !filter(s)) : []); }

// ───── subscriptions ─────
export async function addSub(url, name) {
  url = url.trim();
  if (!/^https?:\/\//i.test(url)) throw "لینک اشتراک باید با http یا https شروع شود";
  const list = subs();
  let sub = list.find((s) => s.url === url);
  if (!sub) { sub = { id: uuid(), url, name: name || hostOf(url), updated: 0, count: 0 }; list.push(sub); setSubs(list); }
  return refreshSub(sub.id);
}
export async function refreshSub(id) {
  const list = subs(); const sub = list.find((s) => s.id === id); if (!sub) return 0;
  const body = await fetchText(sub.url);
  const parsed = parseLinks(body);
  if (!parsed.length) throw "در این اشتراک کانفیگ پشتیبانی‌شده‌ای نبود";
  // replace this subscription's servers, keeping test results of unchanged ones
  const old = new Map(servers().filter((s) => s.sub === id).map((s) => [s.id, s]));
  const others = servers().filter((s) => s.sub !== id);
  const ids = new Set(others.map((s) => s.id));
  const mine = parsed.filter((p) => !ids.has(p.id)).map((p) => old.get(p.id) || { ...p, sub: id, ping: null, tested: 0, added: Date.now() });
  setServers([...others, ...mine]);
  sub.updated = Date.now(); sub.count = mine.length; setSubs(list);
  geoLookup().catch(() => {});
  return mine.length;
}
export async function refreshAllSubs() {
  let n = 0;
  for (const s of subs()) { try { n += await refreshSub(s.id); } catch {} }
  return n;
}
export function removeSub(id) { setSubs(subs().filter((s) => s.id !== id)); setServers(servers().filter((s) => s.sub !== id)); }
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return u; } };

/** Public free configs (FREE_SOURCES: lists of mirrors). */
export async function fetchFree(onStep) {
  let added = 0;
  for (const mirrors of FREE_SOURCES) {
    for (const url of mirrors) {
      try { onStep && onStep(hostOf(url)); const body = await fetchText(url); const r = addFromText(body, "free"); added += r.added; break; } catch {}
    }
  }
  return added;
}

// ───── health ─────
let testing = null;
export const isTesting = () => !!testing;
/** Test servers through Xray (real delay). onProgress(done, total). */
export async function pingAll(list = null, onProgress = null, limit = 600) {
  if (testing) return testing;
  testing = (async () => {
    const all = servers();
    const pick = (list || all).slice(0, limit);
    const map = new Map(all.map((s) => [s.id, s]));
    for (let i = 0; i < pick.length; i += 120) {
      const chunk = pick.slice(i, i + 120);
      let res = [];
      try { res = (await invoke("test_servers", { outbounds: chunk.map((s) => s.outbound) })) || []; } catch (e) { res = []; }
      chunk.forEach((s, k) => { const m = map.get(s.id); if (m) { m.ping = res[k] ?? -1; m.tested = Date.now(); } });
      save("servers", [...map.values()]);
      emit();
      onProgress && onProgress(Math.min(i + 120, pick.length), pick.length);
    }
    return [...map.values()];
  })();
  try { return await testing; } finally { testing = null; }
}
export const healthy = (list = servers()) => list.filter((s) => s.ping > 0).sort((a, b) => a.ping - b.ping);
export function pingClass(ms) { return ms == null ? "n" : ms <= 0 ? "r" : ms < 400 ? "g" : ms < 900 ? "y" : "r"; }

/** Countries of servers without a flag in their name (ip-api.com batch, 100 per call). */
export async function geoLookup() {
  const cache = geoCache();
  const need = [...new Set(servers().filter((s) => !ccFromName(s.name) && !(s.host in cache)).map((s) => s.host))].slice(0, 400);
  for (let i = 0; i < need.length; i += 100) {
    const part = need.slice(i, i + 100);
    try {
      const r = await http("POST", "http://ip-api.com/batch?fields=status,countryCode,query", { headers: [["Content-Type", "application/json"]], body: JSON.stringify(part), timeout: 15 });
      const arr = JSON.parse(r.body);
      arr.forEach((x, k) => { cache[part[k]] = x && x.status === "success" ? String(x.countryCode || "").toUpperCase() : ""; });
    } catch { part.forEach((h) => (cache[h] = cache[h] ?? "")); }
  }
  save("geo", cache); emit();
}

// ───── favourites & recents ─────
export const favs = () => load("favs", []);
export const isFav = (key) => favs().includes(key);
export function toggleFav(key) { const f = favs(); const i = f.indexOf(key); if (i >= 0) f.splice(i, 1); else f.push(key); save("favs", f); emit(); return i < 0; }
export const recents = () => load("recent", []);
export function pushRecent(r) {
  const l = recents().filter((x) => !(x.engine === r.engine && x.key === r.key));
  l.unshift({ ...r, t: Date.now() }); save("recent", l.slice(0, 20)); emit();
}

/** Group servers by country → [{cc, list, best}], best first. */
export function groupByCountry(list) {
  const g = new Map();
  for (const s of list) { const cc = ccOf(s) || "ZZ"; if (!g.has(cc)) g.set(cc, []); g.get(cc).push(s); }
  return [...g.entries()].map(([cc, l]) => {
    l.sort((a, b) => (a.ping > 0 ? a.ping : 1e9) - (b.ping > 0 ? b.ping : 1e9));
    return { cc: cc === "ZZ" ? "" : cc, list: l, best: l[0]?.ping > 0 ? l[0].ping : null };
  }).sort((a, b) => (a.best ?? 1e9) - (b.best ?? 1e9) || b.list.length - a.list.length);
}

/** The Xray selection: {kind:'smart'} | {kind:'cc', cc} | {kind:'server', id}. */
export const xsel = () => load("xsel", { kind: "smart" });
export const setXsel = (v) => { save("xsel", v); emit(); };
export { toast };
