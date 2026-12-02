// SABI PING Desktop — «راهنما», exactly GuideTab.kt: section chips, numbered sections, accordion cards with an action chip.
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, fa, openUrl } from "../core.js";
import { GUIDE, TELEGRAM, TELEGRAM_ID } from "../data.js";
import { router, card, sec, row } from "../ui.js";

const ROUTE = { auto: "eng/auto" };
export function openRoute(r) {
  if (r.startsWith("tab/")) return router.tab(r.slice(4));
  router.go(ROUTE[r] || r);
}

let openId = "";
export default function guide() {
  const el = h("div", { class: "page" });
  el.append(h("div", { class: "ptitle" }, "راهنما"));
  const heads = {};
  const chipRow = h("div", { class: "chips soft", style: { margin: "4px 0 2px" } });
  for (const s of GUIDE) chipRow.append(h("button", { class: "chip", onclick: () => heads[s.key]?.scrollIntoView({ behavior: document.body.classList.contains("noanim") ? "auto" : "smooth", block: "start" }) }, s.title));
  el.append(chipRow);
  GUIDE.forEach((s, si) => {
    const head = h("div", { class: "gsec" }, h("span", { class: "n" }, fa(si + 1)), h("div", null, h("b", null, s.title), h("small", null, s.intro)));
    heads[s.key] = head; el.append(head);
    s.items.forEach((it, ii) => {
      const id = s.key + ii;
      const item = h("div", { class: "card acc-i" + (openId === id ? " open" : "") });
      const q = h("div", { class: "q", onclick: () => {
        const was = item.classList.contains("open");
        el.querySelectorAll(".acc-i.open").forEach((x) => x.classList.remove("open"));
        if (!was) item.classList.add("open"); openId = was ? "" : id;
      } }, h("span", null, it.q), h("span", { style: { display: "contents" }, html: icon("expand", 24) }));
      const a = h("div", { class: "a" }, h("div", null, it.a), it.act ? h("button", { class: "chip on", style: { marginTop: "12px", height: "40px" }, onclick: (e) => { e.stopPropagation(); openRoute(it.act[1]); } }, it.act[0]) : null);
      item.append(q, a); el.append(item);
    });
  });
  el.append(sec("هنوز سؤال دارید؟"), card(
    row({ icon: "send", t1: "تلگرام صاحب کرمی", t2: h("span", { class: "ltr" }, TELEGRAM_ID), onClick: () => openUrl(TELEGRAM) }),
    row({ icon: "github", t1: "گیت‌هاب صابی پینگ", t2: h("span", { class: "ltr" }, "github.com/sabi-karami/SABI-PING"), onClick: () => openUrl("https://github.com/sabi-karami/SABI-PING/issues") }),
    row({ icon: "bug", t1: "گزارش مشکل", t2: "فایل لاگ و مشخصات دستگاه را بفرستید", onClick: () => router.go("report") })));
  return el;
}
