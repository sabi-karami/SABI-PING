// SABI PING Desktop — appearance (ShellPrefs + ShellTheme of the Android app). © 2026 Saheb Karami — AGPL-3.0-or-later
import { load, save } from "./core.js";
import { THEMES, ACCENTS } from "./data.js";

export const CARDS = [
  { id: "loc", name: "مکان انتخابی" }, { id: "shortcuts", name: "مکان هوشمند و اخیر" }, { id: "map", name: "نقشه" },
  { id: "time", name: "زمان محافظت" }, { id: "engine", name: "موتور اتصال" }, { id: "autoconnect", name: "اتصال خودکار" },
];
const DEF = { skin: "system", accent: "teal", radius: 14, text: 1, compact: false, button: "soft", hero: "arcs", anim: "full", mapAnim: "full", cards: CARDS.map((c) => c.id), hidden: ["autoconnect"] };
export const look = () => { const l = { ...DEF, ...load("look", {}) }; l.cards = [...new Set([...(l.cards || []), ...DEF.cards])].filter((c) => CARDS.some((x) => x.id === c)); return l; };
const fns = new Set();
export const onLook = (f) => (fns.add(f), () => fns.delete(f));
export function setLook(patch) { save("look", { ...load("look", {}), ...patch }); applyLook(); fns.forEach((f) => f()); }
export function resetLook() { save("look", {}); applyLook(); fns.forEach((f) => f()); }

const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
mq && mq.addEventListener && mq.addEventListener("change", () => { if (look().skin === "system") { applyLook(); fns.forEach((f) => f()); } });

/** Resolved palette key: light | dark | amoled | mono */
export function skinKey(l = look()) { return l.skin === "system" ? (mq && mq.matches ? "dark" : "light") : l.skin; }
export const isLight = (l = look()) => { const k = skinKey(l); return k === "light" || k === "mono"; };
export function accentHex(l = look()) {
  const k = skinKey(l);
  if (k === "mono") return "#111111";
  const a = ACCENTS.find((x) => x.id === l.accent);
  if (!a) return /^#[0-9a-f]{6}$/i.test(l.accent) ? l.accent : ACCENTS[0].light;
  return isLight(l) ? a.light : a.dark;
}
export function mix(a, b, t) {
  const p = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
export function palette(l = look()) { const k = skinKey(l); return { ...THEMES[k], accent: accentHex(l), light: isLight(l), key: k }; }

export function applyLook() {
  const l = look(); try { const bat = (JSON.parse(localStorage.getItem("sp2.prefs")) || {}).battery; if (bat === "ultra") l.anim = "off"; else if (bat === "low" && l.anim === "full") l.anim = "reduced"; } catch {}
  const _l = l, pal = palette(l), r = document.documentElement.style;
  for (const [k, v] of Object.entries(pal)) if (typeof v === "string" && v.startsWith("#")) r.setProperty("--" + k, v);
  r.setProperty("--onAccent", pal.light ? "#FFFFFF" : "#0E2A20");
  r.setProperty("--r", (+l.radius) + "px");
  r.setProperty("--fs", String([0.9, 1, 1.12, 1.25][l.text] ?? 1));
  const app = document.getElementById("app") || document.body;
  document.body.classList.toggle("compact", !!l.compact);
  document.body.classList.toggle("lowanim", l.anim === "reduced");
  document.body.classList.toggle("noanim", l.anim === "off");
  for (const b of ["soft", "ring", "filled", "plain"]) app.classList.toggle("btn-" + b, l.button === b);
  app.classList.toggle("btn-flat", l.button === "plain");
  document.documentElement.style.colorScheme = pal.light ? "light" : "dark";
}
export function toggleTheme() { const l = look(); setLook({ skin: isLight(l) ? "dark" : "light" }); }
