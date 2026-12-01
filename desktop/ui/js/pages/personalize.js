// SABI PING Desktop — «شخصی‌سازی», exactly PersonalizeScreen.kt. © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, dialog } from "../core.js";
import { THEME_LIST, ACCENTS, HERO } from "../data.js";
import { look, setLook, resetLook, onLook, accentHex, isLight, CARDS } from "../look.js";
import { router, onDispose, header, card, sec, sw } from "../ui.js";

const BUTTONS = [{ id: "soft", fa: "نرم" }, { id: "ring", fa: "حلقه" }, { id: "filled", fa: "توپر" }, { id: "plain", fa: "ساده" }];
const HEROS = [{ id: "arcs", fa: "سه کمان" }, { id: "solid", fa: "یک‌رنگ" }, { id: "minimal", fa: "ساده" }];
const ANIMS = [{ id: "full", fa: "کامل" }, { id: "reduced", fa: "کم" }, { id: "off", fa: "خاموش" }];
const SKIN_TILE = { system: ["#2A3346", "#E9EEF5"], light: ["#F1F4F8", "#C9D3E0"], dark: ["#172234", "#34445F"], amoled: ["#000000", "#2A2A2A"], mono: ["#FFFFFF", "#444444"] };
const accentName = (l) => ACCENTS.find((a) => a.id === l.accent)?.name || "سفارشی";

function miniPower(style, size) {
  const base = { width: size + "px", height: size + "px", borderRadius: "50%", display: "grid", placeItems: "center", flex: "none" };
  const st = style === "soft" ? { background: "radial-gradient(circle, var(--accent), color-mix(in srgb, var(--accent) 75%, #000))", boxShadow: "0 0 0 6px color-mix(in srgb, var(--accent) 20%, transparent)", color: "var(--onAccent)" }
    : style === "ring" ? { border: "2px solid var(--accent)", color: "var(--accent)" }
    : style === "filled" ? { background: "var(--accent)", color: "var(--onAccent)" } : { color: "var(--accent)" };
  return h("span", { style: { ...base, ...st }, html: icon("power", Math.round(size * 0.5)) });
}
function heroMini(id) {
  const c = (isLight() ? HERO.light : HERO.dark).on;
  let body;
  if (id === "solid") body = `<rect width="1000" height="578" fill="${c[2]}"/>`;
  else if (id === "minimal") body = `<rect width="1000" height="578" fill="${c[0]}"/>` + [800, 583, 390].map((r) => `<circle cx="500" cy="641" r="${r}" fill="none" stroke="${c[3]}" stroke-width="14"/>`).join("");
  else body = `<rect width="1000" height="578" fill="${c[0]}"/><circle cx="500" cy="641" r="800" fill="${c[1]}"/><circle cx="500" cy="641" r="583" fill="${c[2]}"/><circle cx="500" cy="641" r="390" fill="${c[3]}"/>`;
  return h("span", { style: { width: "72px", height: "40px", borderRadius: "10px", overflow: "hidden", display: "block" }, html: `<svg viewBox="0 0 1000 578" preserveAspectRatio="none" width="72" height="40">${body}</svg>` });
}
const tileRow = (opts, value, render, onPick) => h("div", { class: "card", style: { display: "flex", gap: "8px", padding: "10px" } },
  ...opts.map((o) => { const on = o.id === value; return h("button", { style: { flex: 1, borderRadius: "16px", padding: "12px 0 10px", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", background: on ? "color-mix(in srgb, var(--accent) 12%, transparent)" : "color-mix(in srgb, var(--surfaceHigh) 40%, transparent)", outline: on ? "1.5px solid var(--accent)" : "none", color: on ? "var(--accent)" : "var(--dim)", fontSize: ".9em" }, onclick: () => onPick(o.id) }, render(o), o.fa); }));
const softSeg = (opts, value, onPick, big = false) => h("div", { style: { display: "flex", borderRadius: "14px", background: "color-mix(in srgb, var(--surfaceHigh) 60%, transparent)", padding: "4px" } },
  ...opts.map((o, i) => { const on = o.id === value; return h("button", { style: { flex: 1, borderRadius: "12px", padding: "10px 0", display: "flex", flexDirection: "column", alignItems: "center", background: on ? "color-mix(in srgb, var(--accent) 16%, transparent)" : "none", color: on ? "var(--accent)" : "var(--dim)", fontWeight: on ? 700 : 400 }, onclick: () => onPick(o.id) }, big ? h("b", { style: { fontSize: (14 + i * 3) + "px" } }, "آ") : null, h("span", { style: { fontSize: big ? ".82em" : "1em" } }, o.fa)); }));

function hsvHex(hh, s, v) {
  const f = (n) => { const k = (n + hh / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return "#" + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}
async function customColor() {
  let hue = 160, sat = 0.75;
  const pv = h("div", { style: { height: "48px", borderRadius: "14px", marginTop: "4px" } });
  const upd = () => (pv.style.background = hsvHex(hue, sat, 0.85));
  const range = (min, max, step, val, on) => { const r = h("input", { type: "range", min, max, step }); r.value = val; r.oninput = () => { on(+r.value); upd(); }; return r; };
  const body = h("div", null, pv, h("div", { style: { marginTop: "12px", fontSize: ".92em" } }, "رنگ"),
    h("div", { style: { height: "10px", borderRadius: "5px", background: "linear-gradient(90deg," + [0, 60, 120, 180, 240, 300, 360].map((x) => hsvHex(x, 0.8, 0.9)).join(",") + ")", direction: "ltr" } }),
    h("div", { dir: "ltr" }, range(0, 360, 1, hue, (v) => (hue = v))), h("div", { style: { fontSize: ".92em" } }, "اشباع"), h("div", { dir: "ltr" }, range(0.35, 1, 0.01, sat, (v) => (sat = v))));
  upd();
  const ok = await dialog({ title: "رنگ دلخواه", body, ok: "انتخاب", cancel: "لغو" });
  if (ok) setLook({ accent: hsvHex(hue, sat, 0.85) });
}

export default function personalize() {
  const el = h("div", { class: "page" });
  function paint() {
    const l = look(); el.innerHTML = "";
    el.append(header("شخصی‌سازی", { actions: [h("button", { class: "chip on", style: { display: "flex", alignItems: "center", gap: "6px", height: "40px" }, onclick: () => resetLook() }, h("span", { style: { display: "contents" }, html: icon("restore", 18) }), "بازنشانی")] }));
    el.append(h("div", { class: "preview" }, miniPower(l.button, 64), h("div", null, h("b", { style: { fontSize: "1.12em", display: "block" } }, "پیش‌نمایش زنده"),
      h("span", { class: "dim", style: { fontSize: ".9em" } }, `${THEME_LIST.find((t) => t.id === l.skin)?.name || ""} · ${accentName(l)} · دکمه ${BUTTONS.find((b) => b.id === l.button)?.fa || ""}`))));
    el.append(sec("پوسته"), h("div", { class: "card", style: { display: "flex", gap: "8px", padding: "12px" } }, ...THEME_LIST.map((t) => {
      const on = t.id === l.skin, [bg, fg] = SKIN_TILE[t.id];
      const bar = (w, c) => h("i", { style: { width: w, height: "6px", borderRadius: "3px", background: c, display: "block" } });
      return h("button", { style: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", color: on ? "var(--accent)" : "var(--dim)", fontWeight: on ? 700 : 400, fontSize: ".86em" }, onclick: () => setLook({ skin: t.id }) },
        h("span", { style: { width: "100%", aspectRatio: "1", borderRadius: "16px", background: bg, border: on ? "2px solid var(--accent)" : "1px solid var(--stroke)", padding: "10px", display: "flex", flexDirection: "column", justifyContent: "center", gap: "5px" } },
          bar("55%", t.id === "mono" ? "#000" : "var(--accent)"), bar("100%", fg), bar("80%", fg)), t.name);
    })));
    el.append(h("div", { class: "sec", style: { display: "flex" } }, h("span", { style: { flex: 1 } }, "رنگ اصلی"), h("span", { style: { fontWeight: 400, fontSize: ".86em" } }, accentName(l))));
    const sw8 = h("div", { class: "card", style: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px", gap: "4px" } });
    for (const a of ACCENTS) {
      const on = a.id === l.accent;
      sw8.append(h("button", { title: a.name, style: { width: "32px", height: "32px", borderRadius: "50%", background: isLight() ? a.light : a.dark, display: "grid", placeItems: "center", color: "#fff", boxShadow: on ? "inset 0 0 0 3px rgba(255,255,255,.85)" : "none" }, onclick: () => setLook({ accent: a.id }), html: on ? icon("check", 18) : "" }));
    }
    sw8.append(h("button", { title: "رنگ دلخواه", style: { width: "32px", height: "32px", borderRadius: "50%", background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)", display: "grid", placeItems: "center", color: "#fff", boxShadow: !ACCENTS.some((a) => a.id === l.accent) ? "inset 0 0 0 3px rgba(255,255,255,.85)" : "none" }, onclick: customColor, html: icon("colorize", 16) }));
    el.append(sw8);
    const radVal = h("span", { class: "badge", style: { margin: 0 } }, l.radius + " dp");
    const rad = h("input", { type: "range", min: 0, max: 28, step: 1 }); rad.value = l.radius;
    rad.oninput = () => { radVal.textContent = rad.value + " dp"; document.documentElement.style.setProperty("--r", rad.value + "px"); };
    rad.onchange = () => setLook({ radius: +rad.value });
    const comp = sw(!!l.compact, (v) => setLook({ compact: v }));
    el.append(sec("سطح‌ها و متن"), h("div", { class: "card", style: { padding: "14px" } },
      h("div", { style: { display: "flex", alignItems: "center" } }, h("b", { style: { flex: 1, fontWeight: 600 } }, "گردی گوشه‌ها"), radVal),
      h("div", { dir: "ltr", style: { direction: "rtl" } }, rad),
      h("div", { style: { display: "flex", fontSize: ".78em" }, class: "faint" }, h("span", { style: { flex: 1 } }, "0"), h("span", null, "28")),
      h("div", { style: { height: "1px", background: "var(--stroke)", margin: "10px 0" } }),
      h("b", { style: { fontWeight: 600, display: "block", marginBottom: "8px" } }, "اندازه‌ی متن"),
      softSeg([{ id: 0, fa: "کوچک" }, { id: 1, fa: "عادی" }, { id: 2, fa: "بزرگ" }, { id: 3, fa: "خیلی بزرگ" }], l.text, (v) => setLook({ text: v }), true),
      h("div", { style: { height: "1px", background: "var(--stroke)", margin: "10px 0" } }),
      h("div", { style: { display: "flex", alignItems: "center", gap: "10px" } }, h("span", { class: "ic", style: { width: "40px", height: "40px", borderRadius: "12px", background: "var(--tint)", color: "var(--accent)", display: "grid", placeItems: "center" }, html: icon("compact", 22) }),
        h("div", { style: { flex: 1 } }, h("b", { style: { fontWeight: 600, display: "block" } }, "حالت فشرده"), h("span", { class: "dim", style: { fontSize: ".86em" } }, "فاصله‌های کمتر و کارت‌های کوچک‌تر")), comp)));
    el.append(sec("ظاهر دکمه اتصال"), tileRow(BUTTONS, l.button, (o) => miniPower(o.id, 44), (id) => setLook({ button: id })));
    el.append(sec("ظاهر بالای صفحه"), tileRow(HEROS, l.hero, (o) => heroMini(o.id), (id) => setLook({ hero: id })));
    const mapSub = { full: "حرکت نرم تا کشور خروجی و نقطه‌ی تپنده", reduced: "حالت کم‌مصرف: فقط یک حرکت، بدون تپش", off: "حالت فوق‌کم‌مصرف: نقشه ثابت است" }[l.anim];
    el.append(sec("انیمیشن‌ها"), h("div", { class: "card", style: { padding: "12px" } },
      softSeg(ANIMS, l.anim, (v) => setLook({ anim: v })),
      h("div", { class: "dim", style: { fontSize: ".86em", marginTop: "8px", lineHeight: 1.8 } }, "در کامپیوترهای ضعیف‌تر «کم» یا «خاموش» برنامه را روان‌تر می‌کند و مصرف کمتری دارد. در حالت‌های کم‌مصرف باتری، انیمیشن‌ها خودکار کم یا خاموش می‌شوند."),
      h("div", { style: { height: "1px", background: "var(--stroke)", margin: "10px 0" } }),
      h("div", { style: { display: "flex", alignItems: "center", gap: "10px" } }, h("div", { style: { flex: 1 } }, h("b", { style: { fontWeight: 600, display: "block" } }, "انیمیشن نقشه"), h("span", { class: "dim", style: { fontSize: ".86em" } }, mapSub)),
        sw(l.mapAnim !== "off" && l.mapAnim !== false, (v) => setLook({ mapAnim: v ? "full" : "off" }), l.anim === "off"))));
    const active = l.cards.filter((c) => !l.hidden.includes(c)).length;
    el.append(h("div", { class: "sec", style: { display: "flex" } }, h("span", { style: { flex: 1 } }, "کارت‌های صفحه خانه"), h("span", { style: { fontWeight: 400, fontSize: ".86em" } }, `${active.toLocaleString("fa")} از ${l.cards.length.toLocaleString("fa")} فعال`)));
    const list = card();
    l.cards.forEach((id, i) => {
      const name = CARDS.find((c) => c.id === id)?.name || id;
      const mv = (d) => { const c = [...l.cards]; const [x] = c.splice(i, 1); c.splice(i + d, 0, x); setLook({ cards: c }); };
      const ib = (ico, t, dis, f) => h("button", { class: "ibtn", title: t, style: { width: "34px", height: "34px", opacity: dis ? 0.3 : 1 }, onclick: () => !dis && f(), html: icon(ico, 22) });
      list.append(h("div", { class: "row static", style: { minHeight: "54px", padding: "8px 14px" } }, h("span", { style: { flex: 1 } }, name),
        ib("expandLess", "بالا", i === 0, () => mv(-1)), ib("expand", "پایین", i === l.cards.length - 1, () => mv(1)),
        sw(!l.hidden.includes(id), (on) => setLook({ hidden: on ? l.hidden.filter((x) => x !== id) : [...l.hidden, id] }))));
    });
    el.append(list);
  }
  paint();
  onDispose(onLook(() => { const y = el.closest(".screen")?.scrollTop; paint(); const s = el.closest(".screen"); if (s && y != null) s.scrollTop = y; }));
  return el;
}
