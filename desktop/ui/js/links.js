// SABI PING desktop — share-link parser (vless, vmess, trojan, ss) → Xray outbounds.
// Copyright (C) 2026 Saheb Karami — AGPL-3.0-or-later

const FINGERPRINTS = new Set(["chrome", "firefox", "safari", "ios", "android", "edge", "360", "qq", "random", "randomized"]);
const SS_METHODS = new Set([
  "aes-128-gcm", "aes-256-gcm", "chacha20-poly1305", "chacha20-ietf-poly1305",
  "xchacha20-poly1305", "xchacha20-ietf-poly1305", "none", "plain",
  "2022-blake3-aes-128-gcm", "2022-blake3-aes-256-gcm", "2022-blake3-chacha20-poly1305",
]);

export function b64decode(s) {
  s = String(s).trim().replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

function isPrivateHost(h) {
  return /^(127\.|10\.|192\.168\.|169\.254\.|0\.|localhost$)/i.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === "::1" || h === "";
}

function cleanName(n, fallback) {
  n = safeDecode(n || "").replace(/\s+/g, " ").trim();
  if (!n) n = fallback;
  return n.length > 64 ? n.slice(0, 64) + "…" : n;
}

function splitList(v) {
  return v ? safeDecode(v).split(",").map((x) => x.trim()).filter(Boolean) : undefined;
}

function stream(p, address, defSecurity = "none") {
  let network = (p.type || "tcp").toLowerCase();
  if (network === "raw") network = "raw";
  if (network === "splithttp" || network === "h2" || network === "http") network = "xhttp";
  if (network === "mkcp") network = "kcp";
  if (!["tcp", "raw", "ws", "grpc", "xhttp", "httpupgrade", "kcp"].includes(network)) return null;
  let security = (p.security || defSecurity).toLowerCase();
  if (security === "xtls") security = "tls";
  if (!["none", "tls", "reality"].includes(security)) security = "none";
  const host = p.host ? safeDecode(p.host) : "";
  const path = p.path ? safeDecode(p.path) : "";
  const ss = { network, security };
  let fp = (p.fp || "chrome").toLowerCase();
  if (!FINGERPRINTS.has(fp)) fp = "chrome";
  const sni = safeDecode(p.sni || p.peer || "") || host || address;
  if (security === "tls") {
    ss.tlsSettings = { serverName: sni, fingerprint: fp };
    const alpn = splitList(p.alpn);
    if (alpn) ss.tlsSettings.alpn = alpn;
  } else if (security === "reality") {
    if (!p.pbk) return null;
    ss.realitySettings = {
      serverName: sni, fingerprint: fp, publicKey: p.pbk,
      shortId: p.sid || "", spiderX: p.spx ? safeDecode(p.spx) : "",
    };
  }
  if (network === "ws") {
    ss.wsSettings = { path: path || "/" };
    if (host) ss.wsSettings.host = host;
  } else if (network === "grpc") {
    ss.grpcSettings = { serviceName: safeDecode(p.serviceName || "") || path, multiMode: p.mode === "multi" };
    if (p.authority) ss.grpcSettings.authority = safeDecode(p.authority);
  } else if (network === "xhttp") {
    ss.xhttpSettings = { path: path || "/", mode: p.mode || "auto" };
    if (host) ss.xhttpSettings.host = host;
    if (p.extra) {
      try {
        const ex = JSON.parse(safeDecode(p.extra));
        if (ex && typeof ex === "object" && Object.keys(ex).every((k) => /^[A-Za-z]+$/.test(k))) ss.xhttpSettings.extra = ex;
      } catch {}
    }
  } else if (network === "httpupgrade") {
    ss.httpupgradeSettings = { path: path || "/" };
    if (host) ss.httpupgradeSettings.host = host;
  } else if (network === "kcp") {
    ss.kcpSettings = { header: { type: p.headerType || "none" } };
    if (p.seed) ss.kcpSettings.seed = p.seed;
  } else if ((p.headerType || "") === "http") {
    ss.tcpSettings = {
      header: { type: "http", request: { path: [path || "/"], headers: host ? { Host: splitList(host) } : {} } },
    };
  }
  return ss;
}

function parseUrlLike(link) {
  // vless://user@host:port?query#name  — parse manually (URL() is inconsistent for odd schemes)
  const m = link.match(/^([a-z0-9]+):\/\/([^@]*)@(\[[^\]]+\]|[^:/?#]+):(\d+)\/?(\?[^#]*)?(#.*)?$/i);
  if (!m) return null;
  const params = {};
  for (const kv of (m[5] || "").slice(1).split("&")) {
    if (!kv) continue;
    const i = kv.indexOf("=");
    const k = i < 0 ? kv : kv.slice(0, i);
    params[k] = i < 0 ? "" : kv.slice(i + 1).replace(/\+/g, "%20");
  }
  return {
    user: safeDecode(m[2]), host: m[3].replace(/^\[|\]$/g, ""), port: +m[4],
    params, name: (m[6] || "").slice(1),
  };
}

function parseVless(link) {
  const u = parseUrlLike(link); if (!u || !u.user) return null;
  const st = stream(u.params, u.host); if (!st) return null;
  const user = { id: u.user, encryption: u.params.encryption || "none" };
  // Xray refuses plaintext VLESS (no TLS/Reality and no VLESS encryption) to public hosts.
  if (st.security === "none" && user.encryption === "none") return null;
  if (u.params.flow) user.flow = u.params.flow;
  return { proto: "vless", host: u.host, port: u.port, name: u.name, key: u.user,
    outbound: { protocol: "vless", settings: { vnext: [{ address: u.host, port: u.port, users: [user] }] }, streamSettings: st } };
}

function parseTrojan(link) {
  const u = parseUrlLike(link); if (!u || !u.user) return null;
  const st = stream(u.params, u.host, "tls"); if (!st) return null;
  return { proto: "trojan", host: u.host, port: u.port, name: u.name, key: u.user,
    outbound: { protocol: "trojan", settings: { servers: [{ address: u.host, port: u.port, password: u.user }] }, streamSettings: st } };
}

function parseVmess(link) {
  let j;
  try { j = JSON.parse(b64decode(link.slice(8).split("#")[0])); } catch { return null; }
  if (!j || !j.add || !j.port || !j.id) return null;
  const p = {
    type: j.net || "tcp", security: j.tls === "tls" ? "tls" : (j.tls === "reality" ? "reality" : "none"),
    sni: j.sni || "", host: j.host || "", path: j.path || "", alpn: j.alpn || "", fp: j.fp || "",
    headerType: j.type || "", serviceName: j.net === "grpc" ? (j.path || "") : "", mode: j.net === "grpc" ? (j.type === "multi" ? "multi" : "") : "",
    pbk: j.pbk, sid: j.sid,
  };
  if (p.type === "grpc") p.path = "";
  for (const k of ["sni", "host", "path", "alpn", "serviceName"]) p[k] = encodeURIComponent(p[k]);
  const address = String(j.add).trim(), port = +j.port;
  const st = stream(p, address); if (!st) return null;
  return { proto: "vmess", host: address, port, name: encodeURIComponent(j.ps || ""), key: j.id,
    outbound: { protocol: "vmess", settings: { vnext: [{ address, port, users: [{ id: j.id, security: j.scy || "auto" }] }] }, streamSettings: st } };
}

function parseSS(link) {
  let body = link.slice(5), name = "";
  const h = body.indexOf("#"); if (h >= 0) { name = body.slice(h + 1); body = body.slice(0, h); }
  const q = body.indexOf("?"); let query = "";
  if (q >= 0) { query = body.slice(q + 1); body = body.slice(0, q); }
  if (/(^|&)plugin=/.test(query)) return null;
  body = body.replace(/\/$/, "");
  let userinfo, hostport;
  if (body.includes("@")) {
    const at = body.lastIndexOf("@");
    userinfo = body.slice(0, at); hostport = body.slice(at + 1);
    userinfo = safeDecode(userinfo);
    if (!userinfo.includes(":")) { try { userinfo = b64decode(userinfo); } catch { return null; } }
  } else {
    let dec; try { dec = b64decode(body); } catch { return null; }
    const at = dec.lastIndexOf("@"); if (at < 0) return null;
    userinfo = dec.slice(0, at); hostport = dec.slice(at + 1);
  }
  const ci = userinfo.indexOf(":"); if (ci < 0) return null;
  const method = userinfo.slice(0, ci).toLowerCase(), password = userinfo.slice(ci + 1);
  if (!SS_METHODS.has(method)) return null;
  const hm = hostport.match(/^(\[[^\]]+\]|[^:]+):(\d+)$/); if (!hm) return null;
  const host = hm[1].replace(/^\[|\]$/g, ""), port = +hm[2];
  return { proto: "ss", host, port, name, key: password,
    outbound: { protocol: "shadowsocks", settings: { servers: [{ address: host, port, method, password }] } } };
}

export function parseLink(line) {
  line = line.trim();
  const scheme = (line.match(/^([a-z0-9]+):\/\//i) || [])[1]?.toLowerCase();
  let r = null;
  try {
    if (scheme === "vless") r = parseVless(line);
    else if (scheme === "vmess") r = parseVmess(line);
    else if (scheme === "trojan") r = parseTrojan(line);
    else if (scheme === "ss") r = parseSS(line);
  } catch { r = null; }
  if (!r || !r.host || !(r.port > 0 && r.port < 65536) || isPrivateHost(r.host)) return null;
  r.name = cleanName(r.name, `${r.proto.toUpperCase()} ${r.host}`);
  r.id = `${r.proto}|${r.host}|${r.port}|${r.key}|${JSON.stringify(r.outbound.streamSettings || {}).length}`;
  r.raw = line;
  delete r.key;
  return r;
}

/** Parse pasted text, a subscription body (plain or base64) or many links. */
export function parseLinks(text) {
  text = String(text || "").trim();
  if (text && !text.includes("://")) { try { text = b64decode(text); } catch {} }
  const out = [], seen = new Set();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const r = parseLink(line);
    if (r && !seen.has(r.id)) { seen.add(r.id); out.push(r); }
  }
  return out;
}

export const SUPPORTED = ["vless", "vmess", "trojan", "ss"];
