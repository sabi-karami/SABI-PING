// SABI PING Desktop — shared page building blocks (Compose components → DOM). © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon } from "./core.js";

/** Router hooks, filled in by app.js. */
export const router = { go: () => {}, back: () => {}, tab: () => {}, refresh: () => {}, replace: () => {} };

// cleanup for the screen being built
let disposers = [];
export const onDispose = (f) => disposers.push(f);
export const takeDisposers = () => { const d = disposers; disposers = []; return d; };

export function header(title, { back = true, actions = [] } = {}) {
  return h("div", { class: "phead" },
    back ? h("button", { class: "back", title: "بازگشت", onclick: () => router.back(), html: icon("back", 24) }) : null,
    h("h1", null, title), ...actions);
}
export const hbtn = (ico, onClick, title = "", acc = false) => h("button", { class: "hbtn" + (acc ? " acc" : ""), title, onclick: onClick, html: icon(ico, 24) });
export const pageTitle = (t, sub) => [h("div", { class: "ptitle" }, t), sub ? h("div", { class: "psub" }, sub) : null];
export const card = (...kids) => h("div", { class: "card" }, ...kids);
export const cardpad = (...kids) => h("div", { class: "card cardpad" }, ...kids);
export const sec = (t, end) => h("div", { class: "sec" }, t, end || null);
export const note = (t) => h("div", { class: "note", html: t });

/** A list row: {icon, t1, t2, end (Node|string), onClick, chev, bad, plain, cls} */
export function row({ icon: ico, t1, t2, end, onClick, chev = !!onClick, bad = false, plain = false, cls = "", dis = false, title } = {}) {
  const el = h(onClick ? "button" : "div", { class: "row" + (onClick ? "" : " static") + (dis ? " dis" : "") + (cls ? " " + cls : ""), onclick: onClick || null, title: title || null },
    ico ? h("span", { class: "ic" + (bad ? " bad" : "") + (plain ? " plain" : ""), html: typeof ico === "string" ? icon(ico, 24) : "" }, typeof ico === "string" ? null : ico) : null,
    h("span", { class: "tx" }, h("div", { class: "t1" }, t1), t2 ? (t2 instanceof Node ? h("div", { class: "t2" }, t2) : h("div", { class: "t2", html: t2 })) : null),
    end == null ? null : typeof end === "string" ? h("span", { class: "val" }, end) : end,
    chev && end == null ? h("span", { class: "chev", html: icon("chev", 22) }) : null);
  return el;
}

/** M3 switch. */
export function sw(on, onChange, dis = false) {
  const el = h("button", { class: "sw" + (on ? " on" : "") + (dis ? " dis" : ""), role: "switch", "aria-checked": String(!!on) });
  el.addEventListener("click", (e) => { e.stopPropagation(); if (dis) return; on = !on; el.classList.toggle("on", on); el.setAttribute("aria-checked", String(on)); onChange(on, el); });
  el.set = (v) => { on = !!v; el.classList.toggle("on", on); };
  return el;
}
/** A row whose whole surface toggles a switch. */
export function swRow({ icon: ico, t1, t2, value, onChange, dis = false }) {
  const s = sw(value, onChange, dis);
  const r = row({ icon: ico, t1, t2, end: s, onClick: () => s.click(), chev: false, dis });
  return r;
}
/** Segmented control: opts [{id, label, small}] */
export function seg(opts, value, onChange, tint = false) {
  const el = h("div", { class: "seg" + (tint ? " tint" : "") });
  for (const o of opts) {
    const b = h("button", { class: o.id === value ? "on" : "", onclick: () => { $$on(el, b); onChange(o.id); } }, o.label, o.small ? h("small", null, o.small) : null);
    el.append(b);
  }
  return el;
}
function $$on(parent, b) { for (const x of parent.children) x.classList.toggle("on", x === b); }
/** Chips: opts [{id, label}] */
export function chips(opts, value, onChange, cls = "") {
  const el = h("div", { class: "chips " + cls });
  for (const o of opts) { const b = h("button", { class: "chip" + (o.id === value ? " on" : ""), onclick: () => { $$on(el, b); onChange(o.id); } }, o.label); el.append(b); }
  return el;
}
export function btn(label, onClick, cls = "", ico = null) {
  return h("button", { class: "btn " + cls, onclick: onClick }, ico ? h("span", { style: { display: "contents" }, html: icon(ico, 20) }) : null, label);
}
export const radio = (on) => h("span", { class: "radio" + (on ? " on" : "") });
export const badge = (t, cls = "") => h("span", { class: "badge " + cls }, t);
export function field(attrs = {}) { const el = h(attrs.multiline ? "textarea" : "input", { class: "field" + (attrs.mono ? " mono" : ""), dir: attrs.mono ? "ltr" : null, placeholder: attrs.placeholder || "", type: attrs.type || null, rows: attrs.rows || null }); el.value = attrs.value ?? ""; if (attrs.oninput) el.addEventListener("input", () => attrs.oninput(el.value)); return el; }
export const lbl = (t) => h("div", { class: "lbl" }, t);
export const progress = (v) => { const el = h("div", { class: "prog" }, h("i", { style: { width: Math.round(v * 100) + "%" } })); el.set = (x) => (el.firstChild.style.width = Math.round(x * 100) + "%"); return el; };
export const spinner = (size = 22) => h("span", { class: "spin", style: { width: size + "px", height: size + "px" } });
export const made = () => h("span", { class: "made" }, "ساخته شده با", h("span", { class: "heart", html: icon("heart", 16) }), "توسط صاحب کرمی");
