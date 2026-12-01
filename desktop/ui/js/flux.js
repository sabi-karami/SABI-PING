// SABI PING Desktop — Flux pool filter + clean IP substitution (shared by conn.js and net pages). © 2026 Saheb Karami — AGPL-3.0-or-later
import { load, save } from "./core.js";
import { ccOf } from "./servers.js";

export const FLUX_DEF = { enabled: false, country: "", ip: "both", failover: 2, race: 4 };
export const flux = () => ({ ...FLUX_DEF, ...load("eng.flux", {}) });
const isV6 = (h) => String(h).includes(":");
const isIp = (h) => /^\d+\.\d+\.\d+\.\d+$/.test(h) || isV6(h);

/** Narrow a server pool by Flux country / IP version (never returns empty if the input wasn't). */
export function fluxFilter(pool) {
  const f = flux(); if (!f.enabled) return pool;
  let p = pool;
  if (f.country) { const c = p.filter((s) => ccOf(s) === f.country); if (c.length) p = c; }
  if (f.ip === "v4") { const c = p.filter((s) => !isV6(s.host)); if (c.length) p = c; }
  if (f.ip === "v6") { const c = p.filter((s) => isV6(s.host)); if (c.length) p = c; }
  return p;
}

/** Is this outbound a CDN (Cloudflare-fronted) config? */
export function isCdn(ob) {
  const st = ob?.streamSettings || {};
  return ["ws", "grpc", "xhttp", "httpupgrade", "splithttp"].includes(st.network) && st.security === "tls";
}
const addrRef = (ob) => ob?.settings?.vnext?.[0] || ob?.settings?.servers?.[0] || null;
/** Copy of outbound with its address replaced by ip, keeping the original host as SNI/Host. */
export function withAddress(ob, ip) {
  const o = JSON.parse(JSON.stringify(ob)); const a = addrRef(o); if (!a) return o;
  const host = a.address; a.address = ip;
  const st = o.streamSettings || (o.streamSettings = {});
  if (!isIp(host)) {
    st.tlsSettings = st.tlsSettings || {}; if (!st.tlsSettings.serverName) st.tlsSettings.serverName = host;
    for (const k of ["wsSettings", "httpupgradeSettings", "xhttpSettings"]) if (st[k] && !st[k].host && !(st[k].headers || {}).Host) st[k].host = host;
  }
  return o;
}
export const sniOf = (ob) => { const st = ob?.streamSettings || {}; return st.tlsSettings?.serverName || st.realitySettings?.serverName || addrRef(ob)?.address || ""; };

export const cleanIps = () => load("cleanip", {});        // { netKey: [{ip, ms}] }
export const setCleanIps = (k, l) => save("cleanip", { ...cleanIps(), [k]: l });
export const cleanOn = () => load("cleanip.apply", false);
/** Apply the best clean IP for the current network to CDN outbounds. */
export function applyClean(outbounds, netKey) {
  if (!cleanOn()) return outbounds;
  const best = (cleanIps()[netKey || "_"] || cleanIps()._ || [])[0];
  if (!best) return outbounds;
  return outbounds.map((o) => (isCdn(o) ? withAddress(o, best.ip) : o));
}
