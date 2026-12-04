// SABI PING Desktop — app shell: bottom navigation + push navigation stack (MainActivity / NavHost). © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, overlayOpen } from "./core.js";
import { router, takeDisposers, header } from "./ui.js";
import { applyLook } from "./look.js";
import { bootConn } from "./conn.js";
import home from "./pages/home.js";
import engines, { autoSettings, xraySettings, powSettings, torSettings, directSettings, firefoxPage, windscribePage, gephPage } from "./pages/engines.js";
import speed from "./pages/speed.js";
import guide from "./pages/guide.js";
import profile from "./pages/profile.js";
import serversPage from "./pages/servers.js";
import personalize from "./pages/personalize.js";
import settings, { domainsPage } from "./pages/settings.js";
import { bypassPage, sharePage, logsPage, supportPage, licensesPage, reportPage, batteryPage, startupUpdateCheck } from "./pages/tools.js";
import { fluxPage, cleanipPage, gamednsPage, routetestPage, sniPage } from "./pages/net.js";

const TABS = [
  { id: "vpn", label: "VPN", ico: "power", build: home },
  { id: "engines", label: "موتورها", ico: "star", build: engines },
  { id: "speed", label: "تست سرعت", ico: "speed", build: speed },
  { id: "guide", label: "راهنما", ico: "help", build: guide },
  { id: "profile", label: "پروفایل", ico: "person", build: profile },
];
const ROUTES = {
  "eng/auto": autoSettings, "eng/xray": xraySettings, "eng/pow": powSettings, "eng/tor": torSettings, "eng/direct": directSettings,
  "eng/firefox": firefoxPage, "eng/windscribe": windscribePage, "eng/geph": gephPage,
  servers: serversPage, share: sharePage, flux: fluxPage, cleanip: cleanipPage, gamedns: gamednsPage, routetest: routetestPage, sni: sniPage,
  bypass: bypassPage, logs: logsPage, support: supportPage, report: reportPage, battery: batteryPage, licenses: licensesPage,
  settings, domains: domainsPage, personalize,
};
// engines.js subpages without their own header get one
const TITLES = { "eng/auto": "Auto", "eng/xray": "Xray", "eng/pow": "Power / WARP", "eng/tor": "Tor", "eng/direct": "Direct" };

const view = document.getElementById("view"), nav = document.getElementById("nav");
let curTab = "vpn"; const stack = []; // [{route, el, disp}]

function buildScreen(builder, cls) {
  const el = h("div", { class: "screen " + cls });
  try { el.append(builder()); } catch (e) { console.error(e); el.append(h("div", { class: "page" }, h("div", { class: "note" }, "خطا در ساخت صفحه: " + e))); }
  return { el, disp: takeDisposers() };
}
const kill = (s) => { s.disp.forEach((f) => { try { f(); } catch {} }); };
function routeBuilder(route) {
  const f = ROUTES[route]; if (!f) return null;
  return () => { const x = f(); return x.querySelector && !x.querySelector(".phead") && !x.classList.contains("phead") ? h("div", { class: "page" }, header(TITLES[route] || "", { back: true }), x) : x; };
}

function paintNav() {
  nav.innerHTML = "";
  for (const t of TABS) nav.append(h("button", { class: t.id === curTab ? "on" : "", onclick: () => router.tab(t.id) },
    h("span", { class: "pill" }, h("span", { class: "o", html: icon(t.ico + "O", 24) }), h("span", { class: "f", html: icon(t.ico, 24) })), t.label));
  nav.classList.toggle("hidden", stack.length > 1);
}
function showTab(id) {
  if (!TABS.some((t) => t.id === id)) id = "vpn";
  while (stack.length) { const s = stack.pop(); kill(s); s.el.remove(); }
  curTab = id; save();
  const s = buildScreen(TABS.find((t) => t.id === id).build, "fade");
  stack.push({ route: id, ...s }); view.append(s.el); paintNav();
}
function go(route) {
  const b = routeBuilder(route); if (!b) { console.warn("no route", route); return; }
  const s = buildScreen(b, "push"); s.el.style.zIndex = String(stack.length + 1);
  const under = stack[stack.length - 1]; stack.push({ route, ...s }); view.append(s.el); paintNav();
  if (under) setTimeout(() => { if (stack.includes(under) && stack[stack.length - 1] !== under) under.el.classList.add("covered"); }, 240);
}
function back() {
  if (overlayOpen()) return;
  if (stack.length <= 1) { if (curTab !== "vpn") showTab("vpn"); return; }
  stack[stack.length - 2].el.classList.remove("covered");
  const s = stack.pop(); kill(s); s.el.classList.remove("push"); s.el.classList.add("pop");
  setTimeout(() => s.el.remove(), 180); paintNav();
}
function refresh() {
  const top = stack[stack.length - 1]; if (!top) return;
  const b = stack.length === 1 ? TABS.find((t) => t.id === top.route).build : routeBuilder(top.route);
  kill(top); const s = buildScreen(b, ""); s.el.style.zIndex = top.el.style.zIndex; top.el.replaceWith(s.el); Object.assign(top, s);
}
function replace(route) { const s = stack.length > 1 ? stack.pop() : null; if (s) { kill(s); s.el.remove(); } go(route); }
const save = () => { try { sessionStorage.setItem("sp2.tab", curTab); } catch {} };

Object.assign(router, { go, back, tab: showTab, refresh, replace });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !overlayOpen()) back(); else if (e.altKey && e.key === "ArrowLeft") back(); });
document.addEventListener("mouseup", (e) => { if (e.button === 3) back(); });

applyLook();
showTab((() => { try { return sessionStorage.getItem("sp2.tab"); } catch { return null; } })() || "vpn");
bootConn().catch((e) => console.warn(e));
setTimeout(() => startupUpdateCheck(), 8000);
