// SABI PING Desktop — UI controller
// Copyright (C) 2026 Saheb Karami <sahebkarami@gmail.com> — AGPL-3.0-or-later
import { parseLinks } from "./links.js";
import { T } from "./i18n.js";

const tauri = window.__TAURI__;
const invoke = tauri ? tauri.core.invoke : async (cmd) => { console.warn("no tauri", cmd); return null; };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const FREE_SOURCES = [
  ["https://raw.githubusercontent.com/mhammaddawudi/freeport/configs/alive.txt",
   "https://cdn.jsdelivr.net/gh/mhammaddawudi/freeport@configs/alive.txt",
   "https://fastly.jsdelivr.net/gh/mhammaddawudi/freeport@configs/alive.txt"],
  ["https://raw.githubusercontent.com/patterniha/Free-Configs/main/configs.txt",
   "https://cdn.jsdelivr.net/gh/patterniha/Free-Configs@main/configs.txt"],
];
const CONTACTS = [
  ["c_github", "https://github.com/sabi-karami", '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>'],
  ["c_site", "https://www.sahebkarami.com", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'],
  ["c_mail", "mailto:sahebkarami@gmail.com", '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'],
  ["c_tg", "https://t.me/sahebkarami", '<path d="m21 4-18 7 6 2 2 6 3-4 5 4z"/><path d="m9 13 12-9"/>'],
  ["c_x", "https://x.com/sahebkarami", '<path d="M4 4l16 16M20 4 4 20"/>'],
  ["c_phone", "https://t.me/sahebkarami", '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'],
];

// ───── persistent state ─────
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let servers = load("sp.servers", []);
let selected = load("sp.selected", "auto");
let subs = load("sp.subs", []);
const settings = Object.assign({ lang: "fa", engine: "auto", mode: "proxy", bypassIran: true, torTransport: "snowflake", customBridges: "" }, load("sp.settings", {}));
const persist = () => { save("sp.servers", servers); save("sp.selected", selected); save("sp.subs", subs); save("sp.settings", settings); };

// ───── i18n ─────
const t = (k, vars = {}) => (T[settings.lang][k] ?? T.en[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? "");
function applyLang() {
  document.documentElement.lang = settings.lang;
  document.documentElement.dir = settings.lang === "fa" ? "rtl" : "ltr";
  $$("[data-i18n]").forEach((el) => (el.innerHTML = t(el.dataset.i18n)));
  $$("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  renderAll();
}

// ───── ui helpers ─────
let toastTimer;
function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("on"), 2600); }
function modal({ title, text, input = false, value = "" }) {
  return new Promise((res) => {
    $("#m-title").textContent = title; $("#m-text").textContent = text || "";
    const inp = $("#m-input"); inp.style.display = input ? "" : "none"; inp.value = value;
    $("#modal").classList.add("on"); if (input) setTimeout(() => inp.focus(), 50);
    const done = (v) => { $("#modal").classList.remove("on"); $("#m-ok").onclick = $("#m-cancel").onclick = null; res(v); };
    $("#m-ok").onclick = () => done(input ? inp.value.trim() : true);
    $("#m-cancel").onclick = () => done(null);
  });
}
const pingClass = (p) => (p == null ? "" : p < 0 ? "r" : p < 700 ? "g" : p < 1500 ? "y" : "r");
const pingText = (p) => (p == null ? "—" : p < 0 ? "✕" : `${p} ms`);
const engName = (e) => ({ xray: "Xray", psiphon: "Psiphon", tor: "Tor", auto: t("eng_auto") }[e] || e || "—");
function errText(e) {
  const code = String(e || "").split(":")[0];
  return T[settings.lang]["err_" + code] || String(e || "");
}

// ───── navigation ─────
$$(".nav").forEach((b) => b.addEventListener("click", () => {
  $$(".nav").forEach((x) => x.classList.toggle("on", x === b));
  $$(".page").forEach((p) => p.classList.toggle("on", p.id === "page-" + b.dataset.page));
  if (b.dataset.page === "logs") refreshLogs();
}));
const goto = (page) => $(`.nav[data-page=${page}]`).click();

// ───── segmented controls ─────
function bindSeg(id, key, after) {
  $$(`#${id} button`).forEach((b) => b.addEventListener("click", () => {
    if (conn.state === "busy") return;
    settings[key] = b.dataset.v; persist(); renderSegs(); after && after();
  }));
}
function renderSegs() {
  for (const [id, key] of [["seg-engine", "engine"], ["seg-mode", "mode"], ["seg-lang", "lang"]])
    $$(`#${id} button`).forEach((b) => b.classList.toggle("on", b.dataset.v === settings[key]));
  $("#engine-hint").textContent = t("eng_hint_" + settings.engine);
  $("#mode-hint").textContent = t("mode_hint_" + settings.mode);
}
bindSeg("seg-engine", "engine");
bindSeg("seg-mode", "mode");
bindSeg("seg-lang", "lang", applyLang);

// ───── servers ─────
function addServers(list, source) {
  const have = new Set(servers.map((s) => s.id));
  let n = 0;
  for (const s of list) if (!have.has(s.id)) { s.source = source; s.ping = null; servers.push(s); have.add(s.id); n++; }
  persist(); renderServers(); return n;
}
async function fetchFirst(urls) {
  for (const u of urls) {
    try {
      let body = await invoke("fetch_text", { url: u });
      if (u.includes("api.github.com")) { try { body = atob(JSON.parse(body).content.replace(/\n/g, "")); } catch {} }
      if (body && body.length > 20) return body;
    } catch (e) { console.warn(u, e); }
  }
  return "";
}
async function getFree() {
  setProgress(0, t("sub_fetching"));
  let total = 0;
  for (const mirrors of FREE_SOURCES) total += addServers(parseLinks(await fetchFirst(mirrors)), "free");
  setProgress(null);
  toast(total ? t("added", { n: total }) : t("nothing_found"));
  return total;
}
function setProgress(frac, label = "") {
  const el = $("#srv-progress");
  if (frac == null) { el.classList.remove("on"); return; }
  el.classList.add("on"); el.querySelector("i").style.width = `${Math.round(frac * 100)}%`; el.querySelector("span").textContent = label;
}
let testing = false;
async function testServers(list, onProgress) {
  testing = true; $("#b-test").disabled = true;
  const CH = 120;
  try {
    for (let i = 0; i < list.length; i += CH) {
      const chunk = list.slice(i, i + CH);
      onProgress && onProgress(i, list.length);
      const res = (await invoke("test_servers", { outbounds: chunk.map((s) => s.outbound) })) || [];
      chunk.forEach((s, j) => { s.ping = res[j] ?? -1; s.tested = Date.now(); });
      persist(); renderServers();
    }
    onProgress && onProgress(list.length, list.length);
  } finally { testing = false; $("#b-test").disabled = false; }
}
const healthy = () => servers.filter((s) => s.ping > 0).sort((a, b) => a.ping - b.ping);

function renderServers() {
  const q = ($("#srv-search").value || "").toLowerCase();
  const list = servers.filter((s) => !q || s.name.toLowerCase().includes(q) || s.host.includes(q) || s.proto.includes(q))
    .sort((a, b) => (a.ping > 0 ? a.ping : 1e9) - (b.ping > 0 ? b.ping : 1e9) || ((a.ping ?? 0) - (b.ping ?? 0)));
  $("#srv-count").textContent = t("servers_n", { n: servers.length, a: healthy().length });
  $("#auto-row").classList.toggle("sel", selected === "auto");
  const box = $("#srv-list");
  if (!servers.length) { box.innerHTML = `<div class="empty">${t("no_servers")}</div>`; renderChip(); return; }
  const frag = document.createDocumentFragment();
  for (const s of list.slice(0, 400)) {
    const row = document.createElement("div");
    row.className = "srv" + (selected === s.id ? " sel" : "");
    const st = s.outbound.streamSettings || {};
    row.innerHTML = `<span class="radio"></span><span class="nm"></span><span class="tag">${s.proto}${st.network ? " · " + st.network : ""}${st.security && st.security !== "none" ? " · " + st.security : ""}</span><span class="badge ${pingClass(s.ping)}">${pingText(s.ping)}</span><button class="del" title="delete"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>`;
    row.querySelector(".nm").textContent = s.name;
    row.addEventListener("click", (e) => {
      if (e.target.closest(".del")) { servers = servers.filter((x) => x !== s); if (selected === s.id) selected = "auto"; persist(); renderServers(); return; }
      selected = s.id; persist(); renderServers();
    });
    frag.appendChild(row);
  }
  box.replaceChildren(frag);
  renderChip();
}
function renderChip() {
  const s = servers.find((x) => x.id === selected);
  $("#chip-name").textContent = s ? s.name : t("auto_best");
  const p = s ? s.ping : healthy()[0]?.ping;
  $("#chip-ping").className = "badge " + pingClass(p); $("#chip-ping").textContent = pingText(p);
  $("#chip-count").textContent = t("servers_n", { n: servers.length, a: healthy().length });
}
$("#auto-row").addEventListener("click", () => { selected = "auto"; persist(); renderServers(); });
$("#server-chip").addEventListener("click", () => goto("servers"));
$("#srv-search").addEventListener("input", renderServers);
$("#b-free").addEventListener("click", async () => { $("#b-free").disabled = true; try { await getFree(); } finally { $("#b-free").disabled = false; } });
$("#b-paste").addEventListener("click", async () => {
  let text = "";
  try { text = await navigator.clipboard.readText(); } catch {}
  if (!text) text = (await modal({ title: t("paste"), text: "vless:// vmess:// trojan:// ss://", input: true })) || "";
  if (/^https?:\/\/\S+$/.test(text.trim())) return addSub(text.trim());
  const n = addServers(parseLinks(text), "manual");
  toast(n ? t("added", { n }) : t("nothing_found"));
});
async function addSub(url) {
  if (!url) url = await modal({ title: t("sub_title"), text: t("sub_text"), input: true });
  if (!url || !/^https?:\/\//.test(url)) return;
  if (!subs.includes(url)) subs.push(url);
  const n = addServers(parseLinks(await fetchFirst([url])), "sub");
  persist(); renderSettings(); toast(n ? t("added", { n }) : t("nothing_found"));
}
$("#b-sub").addEventListener("click", () => addSub());
$("#b-test").addEventListener("click", async () => {
  if (testing || !servers.length) return;
  await testServers(servers, (d, n) => setProgress(n ? d / n : 1, t("sub_testing", { d, n })));
  setProgress(null);
});
$("#b-dead").addEventListener("click", () => {
  const before = servers.length; servers = servers.filter((s) => !(s.ping < 0));
  if (!servers.find((s) => s.id === selected)) selected = "auto";
  persist(); renderServers(); toast(t("removed", { n: before - servers.length }));
});
$("#b-clear").addEventListener("click", async () => {
  if (!(await modal({ title: t("clear_confirm"), text: t("sure") }))) return;
  servers = []; selected = "auto"; persist(); renderServers();
});

// ───── settings ─────
function renderSettings() {
  $("#opt-bypass").checked = settings.bypassIran;
  $("#opt-tor").value = settings.torTransport;
  $("#opt-bridges").value = settings.customBridges;
  $("#row-bridges").style.display = settings.torTransport === "custom" ? "" : "none";
  $("#subs-list").textContent = subs.length ? subs.join("  ·  ") : t("no_subs");
  invoke("is_admin").then((a) => { $("#admin-state").textContent = t(a ? "admin_yes" : "admin_no"); $("#b-admin").style.display = a ? "none" : ""; });
}
$("#opt-bypass").addEventListener("change", (e) => { settings.bypassIran = e.target.checked; persist(); });
$("#opt-tor").addEventListener("change", (e) => { settings.torTransport = e.target.value; persist(); renderSettings(); });
$("#opt-bridges").addEventListener("change", (e) => { settings.customBridges = e.target.value; persist(); });
$("#b-update-subs").addEventListener("click", async () => {
  let n = 0; for (const u of subs) n += addServers(parseLinks(await fetchFirst([u])), "sub");
  toast(t("added", { n }));
});
$("#b-admin").addEventListener("click", () => invoke("relaunch_admin").catch(() => {}));

// ───── logs ─────
async function refreshLogs() { const l = (await invoke("logs")) || []; const el = $("#logs"); const end = el.scrollTop + el.clientHeight >= el.scrollHeight - 30; el.textContent = l.join("\n"); if (end) el.scrollTop = el.scrollHeight; }
$("#b-copylogs").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("#logs").textContent); toast(t("copied")); } catch {} });

// ───── connection ─────
const conn = { state: "off", engine: "", since: 0, ping: null, sub: "", cancel: false };
function renderConn() {
  document.body.classList.toggle("on-state", conn.state === "on");
  document.body.classList.toggle("busy-state", conn.state === "busy");
  document.body.classList.toggle("err-state", conn.state === "error");
  $("#st-text").textContent = t({ off: "st_off", on: "st_on", busy: "st_connecting", error: "st_error" }[conn.state]);
  $("#st-sub").textContent = conn.sub || (conn.state === "off" ? t("sub_off") : "");
  $("#st-engine").textContent = conn.state === "on" ? engName(conn.engine) : engName(settings.engine);
  $("#st-ping").textContent = conn.state === "on" ? pingText(conn.ping) : "—";
}
const setSub = (s) => { conn.sub = s; renderConn(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pickOutbounds() {
  const chosen = servers.find((s) => s.id === selected);
  if (chosen) return [chosen.outbound];
  if (!servers.length) { setSub(t("sub_fetching")); await getFree(); }
  if (conn.cancel) return [];
  let good = healthy().filter((s) => Date.now() - (s.tested || 0) < 30 * 60e3);
  if (good.length < 3 && servers.length) {
    const pool = servers.slice().sort((a, b) => (b.ping > 0) - (a.ping > 0)).slice(0, 360);
    await testServers(pool, (d, n) => setSub(t("sub_testing", { d, n })));
    good = healthy();
  }
  return good.slice(0, 30).map((s) => s.outbound);
}

let statusTimer = null;
async function pollStart(engine) {
  clearInterval(statusTimer);
  statusTimer = setInterval(async () => {
    const st = await invoke("status");
    if (!st) return;
    if (conn.state === "busy") {
      if (engine === "tor" && st.torProgress) setSub(t("sub_tor", { p: st.torProgress }));
      if (engine === "psiphon") setSub(t("sub_psiphon"));
    }
  }, 700);
}

async function tryEngine(engine) {
  const req = { engine, outbounds: [], mode: settings.mode, bypassIran: settings.bypassIran, torTransport: settings.torTransport, customBridges: settings.customBridges };
  if (engine === "xray") {
    req.outbounds = await pickOutbounds();
    if (!req.outbounds.length) throw "NO_SERVERS";
  }
  if (conn.cancel) throw "CANCELLED";
  setSub(t("sub_trying", { e: engName(engine) }));
  pollStart(engine);
  await invoke("start", { req });
  for (let i = 0; i < 4 && !conn.cancel; i++) {
    const ms = await invoke("probe");
    if (ms) return ms;
    await sleep(1500);
  }
  throw "PROBE_FAILED";
}

async function connect() {
  conn.cancel = false; conn.state = "busy"; renderConn();
  const order = settings.engine === "auto" ? ["xray", "psiphon", "tor"] : [settings.engine];
  let lastErr = "";
  for (const e of order) {
    if (conn.cancel) break;
    try {
      const ms = await tryEngine(e);
      clearInterval(statusTimer);
      Object.assign(conn, { state: "on", engine: e, since: Date.now(), ping: ms, sub: t("sub_on", { e: engName(e) }) });
      renderConn(); startMonitor(); return;
    } catch (err) {
      lastErr = String(err);
      await invoke("stop").catch(() => {});
      if (lastErr === "NEED_ADMIN") {
        clearInterval(statusTimer); conn.state = "off"; conn.sub = ""; renderConn();
        if (await modal({ title: t("need_admin_t"), text: t("need_admin") })) invoke("relaunch_admin").catch(() => {});
        return;
      }
    }
  }
  clearInterval(statusTimer);
  if (conn.cancel) { conn.state = "off"; conn.sub = ""; }
  else { conn.state = "error"; conn.sub = (errText(lastErr) && settings.engine !== "auto" ? errText(lastErr) + " — " : "") + t("sub_err"); }
  renderConn();
}
async function disconnect() {
  conn.cancel = true; clearInterval(monitorTimer); clearInterval(statusTimer);
  setSub(t("st_stopping"));
  await invoke("stop").catch(() => {});
  Object.assign(conn, { state: "off", sub: "", ping: null }); renderConn();
}
$("#orb").addEventListener("click", () => {
  if (conn.state === "on" || conn.state === "busy") disconnect(); else connect();
});

let monitorTimer = null, tick = 0;
function startMonitor() {
  clearInterval(monitorTimer); tick = 0;
  monitorTimer = setInterval(async () => {
    if (conn.state !== "on") return clearInterval(monitorTimer);
    const s = Math.floor((Date.now() - conn.since) / 1000);
    $("#st-time").textContent = [s / 3600, (s % 3600) / 60, s % 60].map((x) => String(Math.floor(x)).padStart(2, "0")).join(":");
    if (++tick % 5 === 0) {
      const st = await invoke("status");
      if (st && !st.running) {
        Object.assign(conn, { state: "error", sub: errText(st.error) || t("sub_err") }); renderConn(); return clearInterval(monitorTimer);
      }
    }
    if (tick % 15 === 0) { conn.ping = await invoke("probe"); renderConn(); }
  }, 1000);
}

// ───── about ─────
function renderAbout() {
  const box = $("#contacts"); box.innerHTML = "";
  for (const [k, url, icon] of CONTACTS) {
    const b = document.createElement("button");
    b.innerHTML = `<svg viewBox="0 0 24 24">${icon}</svg><span></span>`;
    b.querySelector("span").textContent = t(k);
    if (k === "c_phone") b.querySelector("span").dir = "ltr";
    b.addEventListener("click", () => invoke("open_url", { url }).catch(() => window.open(url)));
    box.appendChild(b);
  }
  invoke("engine_versions").then((v) => ($("#engine-versions").textContent = v || ""));
}

function renderAll() { renderSegs(); renderServers(); renderSettings(); renderConn(); renderAbout(); }

// Restore a running session after a reload.
invoke("status").then((st) => {
  if (st && st.running) { Object.assign(conn, { state: "on", engine: st.engine, since: st.since * 1000, sub: t("sub_on", { e: engName(st.engine) }) }); startMonitor(); renderConn(); }
});
setInterval(() => { if ($("#page-logs").classList.contains("on")) refreshLogs(); }, 1500);
document.addEventListener("contextmenu", (e) => { if (!e.target.closest("textarea,input,.logs")) e.preventDefault(); });
applyLang();
