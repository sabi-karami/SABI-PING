// SABI PING Desktop — «VPN» tab, exactly HomeTab.kt: hero arcs + power, status, location, shortcuts, map, time + engine.
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, fa, clock, countryName, flagImg, sleep, toast, confirmBox, invoke } from "../core.js";
import { HERO, engineName } from "../data.js";
import { C, onConn, toggle, connect, locLabel, engineSel, setEngine, last7, lookupIp, P, setP, EP, setEP } from "../conn.js";
import { servers, healthy, ccOf, recents, setXsel, pingAll, isTesting, onServers } from "../servers.js";
import { look, onLook, isLight, palette, mix, toggleTheme } from "../look.js";
import { loadMap, renderSvg, labelPos } from "../map.js";
import { router, onDispose, sw } from "../ui.js";

const st = () => (C.state === "on" ? "on" : C.state === "connecting" || C.state === "disconnecting" ? "busy" : C.state === "error" ? "err" : "off");
const place = (cc, city) => { const c = cc ? countryName(cc) : ""; return city && c ? `${c} - ${city}` : c; };

export default function home() {
  const root = h("div", { class: "homewrap" });
  const hero = h("div", { class: "hero" });
  const status = h("div", { class: "status" });
  const cards = h("div", { class: "home" });
  root.append(hero, h("div", { class: "powerwrap" }), status, cards);

  // ── hero
  const rings = h("div", { style: { display: "contents" } });
  const ripple = h("div", { class: "ripple" }, h("i"), h("i"));
  const bar = h("div", { class: "bar" },
    h("div", { class: "brand" }, h("img", { src: "assets/logo.png", alt: "" }), "صابی پینگ"),
    h("button", { class: "pal", title: "تغییر پوسته", onclick: () => toggleTheme(), html: icon("palette", 26) }));
  hero.append(rings, ripple, bar);
  const power = h("button", { class: "power", onclick: () => toggle() },
    h("span", { style: { display: "contents" }, html: `<svg class="arc" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" fill="none" stroke="var(--accent)" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="80 220"/></svg>` }),
    h("span", { style: { display: "contents" }, html: icon("power", 24, 'class="glyph"') }));
  root.children[1].append(power);

  function paintHero() {
    const s = st(), l = look(), light = isLight(l);
    const c = (light ? HERO.light : HERO.dark)[s];
    let body;
    if (l.hero === "solid") body = `<rect width="1000" height="578" fill="${c[2]}"/>`;
    else if (l.hero === "minimal") body = `<rect width="1000" height="578" fill="${c[0]}"/>` + [800, 583, 390].map((r) => `<circle cx="500" cy="641" r="${r}" fill="none" stroke="${c[3]}" stroke-width="3"/>`).join("");
    else body = `<rect width="1000" height="578" fill="${c[0]}"/><circle cx="500" cy="641" r="800" fill="${c[1]}"/><circle cx="500" cy="641" r="583" fill="${c[2]}"/><circle cx="500" cy="641" r="390" fill="${c[3]}"/>`;
    rings.innerHTML = `<svg class="rings" viewBox="0 0 1000 578" preserveAspectRatio="none">${body}</svg>`;
    ripple.style.display = C.state === "connecting" && l.anim === "full" ? "" : "none";
    ripple.querySelectorAll("i").forEach((i) => { i.style.borderColor = light ? "#fff" : "var(--accent)"; });
    const w = hero.clientWidth || 412;
    const d = Math.max(104, Math.min(132, w * 0.29));
    root.style.setProperty("--pd", d + "px");
    ripple.style.setProperty("--d0", (w * 0.78) + "px");
    ripple.style.bottom = (-w * 0.578 * 0.109) + "px";
    const pal = palette(l);
    const glyph = s === "on" ? "var(--accent)" : s === "err" ? "var(--bad)" : s === "busy" ? "var(--dim)" : pal.offGlyph;
    power.classList.toggle("busy", s === "busy");
    power.querySelector(".arc circle").setAttribute("stroke", C.state === "disconnecting" ? "var(--warn)" : "var(--accent)");
    const filled = l.button === "filled" && s === "on";
    power.style.background = filled ? "var(--accent)" : l.button === "ring" ? "var(--bg)" : "var(--disc)";
    power.style.border = l.button === "ring" ? `3px solid ${glyph}` : "0";
    power.style.boxShadow = l.button === "plain" || l.button === "ring" ? "none" : "";
    power.querySelector(".glyph").style.color = filled ? "var(--onAccent)" : glyph;
    power.title = C.state === "on" ? "قطع اتصال" : C.state === "connecting" ? "لغو اتصال" : "اتصال";
  }

  // ── status line
  let clockEl = null;
  function paintStatus() {
    status.innerHTML = ""; clockEl = null;
    const off = palette().offText;
    if (C.state === "on") {
      clockEl = h("span", { class: "ltr" }, clock((Date.now() - C.since) / 1000));
      status.append(h("div", { class: "l1" }, h("span", { style: { display: "contents" }, html: icon("lock", 20) }), "محافظت شده", h("span", { class: "sep" }), clockEl));
    } else if (C.state === "connecting") {
      const sec = Math.floor((Date.now() - (C.stepT0 || Date.now())) / 1000);
      const auto = engineSel() === "auto";
      status.append(h("div", { class: "l1" }, "در حال اتصال…"),
        h("div", { class: "l2" }, `${engineName(C.engine)}${auto && C.autoTotal > 1 ? ` · ${fa(C.autoIndex)} از ${fa(C.autoTotal)}` : ""} · ${fa(sec)} ثانیه`),
        C.step ? h("div", { class: "l2", style: { marginTop: "0" } }, C.step) : null,
        sec >= 5 ? h("div", { class: "l2", style: { marginTop: "0", fontSize: ".88em" } }, "لطفاً صبر کنید؛ اتصال در ایران ممکن است تا یک دقیقه طول بکشد.") : null);
    } else if (C.state === "disconnecting") {
      status.append(h("div", { class: "l1 dim" }, "در حال قطع اتصال…"));
    } else if (C.state === "error") {
      status.append(h("div", { class: "l1 bad" }, h("span", { style: { display: "contents" }, html: icon("lockOpen", 20) }), "اتصال برقرار نشد"),
        h("div", { class: "l2" }, C.error || "دوباره لمس کنید یا موتور دیگری انتخاب کنید"));
      if (C.errorCode === "NEED_ADMIN") status.append(h("div", { class: "btnrow", style: { justifyContent: "center", marginTop: "10px" } },
        h("button", { class: "btn sm", onclick: () => invoke("relaunch_admin").catch(() => {}) }, "اجرا با دسترسی مدیر"),
        h("button", { class: "btn sm soft", onclick: () => { setP({ mode: "proxy" }); connect(); } }, "حالت فقط پروکسی")));
    } else {
      status.append(h("div", { class: "l1", style: { color: off } }, h("span", { style: { display: "contents" }, html: icon("lockOpen", 20) }), "محافظت نشده"));
    }
  }

  // ── cards
  const tipFor = () => {
    const on = C.state === "on";
    const name = place(C.cc, C.city) || (on ? "سریع‌ترین مکان" : "مکان شما");
    return { name, sub: on ? "IP شما" : "IP فعلی (محافظت نشده)", ip: C.ip || (C.state === "connecting" ? "…" : "—"), on };
  };
  let mapEl = null, mapKey = "";
  async function paintMap(force) {
    if (!mapEl) return;
    const w = mapEl.clientWidth || 380, hh = mapEl.clientHeight || 168;
    const focus = (C.cc || "IR").toUpperCase();
    const pal = palette();
    const on = C.state === "on";
    const hi = on ? mix(pal.mapLand, pal.accent, pal.light ? 0.42 : 0.55) : mix(pal.mapLand, pal.bad, pal.light ? 0.22 : 0.35);
    const key = [focus, w, hh, hi, pal.mapLand, pal.mapSea].join("|");
    const tip = mapEl.querySelector(".tip");
    const t = tipFor();
    tip.classList.toggle("on", t.on);
    tip.innerHTML = ""; tip.append(h("b", null, t.name), h("small", null, t.sub), h("div", { class: "ip en" }, t.ip));
    if (key === mapKey && !force) return;
    mapKey = key;
    try {
      const map = await loadMap();
      const svg = renderSvg(map, focus, w, hh, { land: pal.mapLand, sea: pal.mapSea, border: pal.mapBorder, hi });
      const [x, y] = labelPos(map, focus, w, hh);
      const g = mapEl.querySelector(".g"); g.innerHTML = svg;
      const dot = mapEl.querySelector(".dot"); dot.style.left = x + "px"; dot.style.top = y + "px";
      dot.style.display = map.countries[focus] ? "" : "none";
    } catch (e) { console.warn(e); }
  }

  function locationCard() {
    const eng = engineSel(), ll = locLabel(eng === "auto" ? "xray" : eng);
    const on = C.state === "on";
    let title, sub;
    if (eng === "direct") { title = "مستقیم (بدون سرور)"; sub = engineName("direct"); }
    else if (on && C.cc) { title = place(C.cc, C.city); sub = "مکان فعلی"; }
    else if (ll.smart) { title = eng === "warp" ? "Cloudflare WARP" : "سریع‌ترین مکان"; sub = eng === "warp" ? "مکان فعلی · خروجی Cloudflare" : "مکان هوشمند"; }
    else if (ll.text && !ll.cc) { title = ll.text; sub = "کانفیگ انتخاب‌شده"; }
    else if (ll.text && (eng === "xray" || eng === "auto")) { title = ll.text; sub = "کانفیگ انتخاب‌شده"; }
    else { title = place(ll.cc, ll.text); sub = "مکان انتخاب‌شده"; }
    const smart = !ll.cc || eng === "direct";
    return h("div", { class: "card loc", onclick: () => router.go("servers") },
      smart ? h("span", { class: "gl", html: icon("globe", 28) }) : flagImg(ll.cc),
      h("div", { class: "tx" }, h("div", { class: "k" }, sub), h("div", { class: "v" }, title)),
      C.state === "off" || C.state === "error" ? h("span", { class: "chg" }, "تغییر") : h("span", { class: "chev", html: icon("chev", 24), style: { color: "var(--dim)" } }));
  }
  function shortcuts() {
    const best = healthy()[0];
    const on = C.state === "on";
    const rs = recents(); const last = rs[on ? 1 : 0];
    const tile = (title, ico, cc, value, detail, accent, onClick) => h("div", { class: "card mini", onclick: onClick },
      h("div", { class: "k", html: icon(ico, 18) + `<span>${title}</span>` }),
      h("div", { style: { marginTop: "auto", display: "flex", alignItems: "center", gap: "8px" } },
        cc ? flagImg(cc, "flag sm") : null,
        h("div", { style: { minWidth: 0, flex: 1 } }, h("div", { class: "v" + (accent ? "" : " dim"), style: { marginTop: 0 } }, value), detail ? h("div", { class: "s ltr", style: { textAlign: "start" } }, detail) : null)));
    const bcc = best ? ccOf(best) : "";
    return h("div", { class: "grid2" },
      tile("مکان هوشمند", "bolt", bcc, best ? (bcc ? countryName(bcc) : best.name) : isTesting() ? "در حال پینگ…" : "یافتن سریع‌ترین", best ? `Xray · ${best.ping} ms` : null, !!best, async () => {
        if (!best) { toast("در حال پینگ گرفتن سرورها…"); await pingAll(); return; }
        if (C.state !== "off" && C.state !== "error") return toast("برای تغییر مکان، اول اتصال را قطع کنید");
        setEngine(engineSel() === "auto" ? "auto" : "xray"); setXsel(bcc ? { kind: "cc", cc: bcc } : { kind: "server", id: best.id }); connect();
      }),
      tile("مکان اخیر", "clock", last?.cc && last.cc !== "IR" ? last.cc : "", last ? (last.cc && last.cc !== "IR" && last.engine !== "direct" ? countryName(last.cc) : last.engine === "direct" ? "مستقیم (بدون سرور)" : last.name || engineName(last.engine)) : "هنوز اتصالی نیست", last ? engineName(last.engine) : null, !!last, () => {
        if (!last) return;
        if (C.state !== "off" && C.state !== "error") return toast("برای تغییر مکان، اول اتصال را قطع کنید");
        applyRecent(last); connect();
      }));
  }
  function mapCard() {
    mapEl = h("div", { class: "card mapcard", onclick: () => lookupIp().catch(() => {}) },
      h("div", { class: "g" }), h("span", { class: "dot" }), h("div", { class: "tip" }));
    setTimeout(() => paintMap(true), 0);
    return mapEl;
  }
  function timeCard() {
    const days = last7(); const max = Math.max(60, ...days.map((d) => d.sec)); const week = days.reduce((a, d) => a + d.sec, 0);
    const hh = Math.floor(week / 3600), mm = Math.floor((week % 3600) / 60);
    return h("div", { class: "card bcard" },
      h("div", { class: "k" }, "زمان محافظت"),
      h("div", { style: { marginTop: "auto" } }, h("div", { class: "v" }, hh > 0 ? fa(hh) + " ساعت" : mm > 0 ? fa(mm) + " دقیقه" : "۰ دقیقه"), h("div", { class: "s" }, "این هفته")),
      h("div", { class: "bars", dir: "ltr" }, ...days.map((d) => h("i", { class: d.today ? "today" : "", style: { background: d.sec > 0 ? "var(--surfaceHigh)" : "var(--stroke)" } }, d.sec > 0 ? h("b", { style: { height: Math.max(20, (d.sec / max) * 100) + "%" } }) : null))));
  }
  function engineCard() {
    const sel = engineSel(), live = C.state === "on" || C.state === "connecting";
    const base = sel === "auto" && !live ? "Auto" : engineName(live ? C.engine : sel);
    return h("div", { class: "card bcard", onclick: () => router.tab("engines") },
      h("div", { class: "k" }, "موتور اتصال", h("span", { html: icon("chev", 20), style: { color: "var(--dim)" } })),
      h("div", { style: { marginTop: "auto" } }, h("div", { class: "s" }, C.state === "on" ? "متصل با:" : sel === "auto" ? "انتخاب:" : "موتور:"), h("div", { class: "v ltr", style: { textAlign: "start" } }, base)));
  }
  function autoCard() {
    const s = sw(P().autoconnect, (v) => setP({ autoconnect: v }));
    return h("div", { class: "card bcard", style: { flexDirection: "row", alignItems: "center" } },
      h("div", { style: { flex: 1 } }, h("div", { class: "k" }, "اتصال خودکار"), h("div", { class: "v" }, P().autoconnect ? "روشن" : "خاموش")), s);
  }
  function paintCards() {
    cards.innerHTML = ""; mapEl = null; mapKey = "";
    const l = look(); const list = l.cards.filter((c) => !l.hidden.includes(c));
    const make = { loc: locationCard, shortcuts, map: mapCard, time: timeCard, engine: engineCard, autoconnect: autoCard };
    const pairs = [["time", "engine"], ["engine", "time"]];
    for (let i = 0; i < list.length; i++) {
      const a = list[i], b = list[i + 1];
      if (b && pairs.some(([x, y]) => x === a && y === b)) { cards.append(h("div", { class: "grid2" }, make[a](), make[b]())); i++; }
      else cards.append(make[a]());
    }
  }
  const paintAll = () => { paintHero(); paintStatus(); paintCards(); };
  paintAll();
  let lastState = C.state, lastCc = C.cc, lastIp = C.ip;
  onDispose(onConn(() => {
    paintHero(); paintStatus();
    if (C.state !== lastState || C.cc !== lastCc || C.ip !== lastIp) { lastState = C.state; lastCc = C.cc; lastIp = C.ip; paintCards(); }
  }));
  onDispose(onLook(paintAll));
  onDispose(onServers(() => { if (C.state !== "connecting") paintCards(); }));
  const tick = setInterval(() => { if (clockEl && C.state === "on") clockEl.textContent = clock((Date.now() - C.since) / 1000); }, 1000);
  onDispose(() => clearInterval(tick));
  const ro = new ResizeObserver(() => { paintHero(); paintMap(); });
  ro.observe(hero); onDispose(() => ro.disconnect());
  return root;
}

export function applyRecent(r) {
  setEngine(engineSel() === "auto" && r.engine === "xray" ? "auto" : r.engine);
  try {
    if (r.engine === "xray") setXsel(JSON.parse(r.key || '{"kind":"smart"}'));
    else if (r.engine === "windscribe") setEP("ws", { loc: r.key || null });
    else if (r.engine === "geph") setEP("geph", { exit: JSON.parse(r.key || "null") });
    else if (r.engine === "psiphon") setEP("pow", { region: r.key || "" });
  } catch {}
}
