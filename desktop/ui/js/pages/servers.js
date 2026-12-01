// SABI PING Desktop — «سرورها و کانفیگ‌ها» (ServersTab.kt): fastest, all countries per engine, my configs, favourites, recents.
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, fa, toast, dialog, confirmBox, prompt, sheet, pickFile, copyText, readClipboard, countryName, flagImg, invoke, load } from "../core.js";
import { ENGINE, engineName, PSIPHON_REGIONS, errText } from "../data.js";
import { C, connect, disconnect, engineSel, setEngine, EP, setEP, present } from "../conn.js";
import { windscribe, geph } from "../accounts.js";
import * as S from "../servers.js";
import { router, onDispose, header, hbtn, card, sec, note, row, chips, btn, badge, field } from "../ui.js";

export function timeAgo(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "همین حالا"; if (s < 3600) return fa(Math.floor(s / 60)) + " دقیقه پیش";
  if (s < 86400) return fa(Math.floor(s / 3600)) + " ساعت پیش"; return fa(Math.floor(s / 86400)) + " روز پیش";
}
const pingEl = (ms) => h("span", { class: "ping " + S.pingClass(ms) }, ms == null ? "—" : ms <= 0 ? "×" : fa(ms) + " ms");
const star = (key) => { const b = h("button", { class: "ibtn", title: "علاقه‌مندی", html: icon(S.isFav(key) ? "star" : "starO", 22), style: { color: S.isFav(key) ? "var(--warn)" : "var(--dim)" } }); b.onclick = (e) => { e.stopPropagation(); const on = S.toggleFav(key); b.innerHTML = icon(on ? "star" : "starO", 22); b.style.color = on ? "var(--warn)" : "var(--dim)"; }; return b; };

/** Select a target and (re)connect: {engine, cc, serverId} */
export async function applyTarget(t) {
  if (t.engine === "xray") S.setXsel(t.serverId ? { kind: "server", id: t.serverId } : t.cc ? { kind: "cc", cc: t.cc } : { kind: "smart" });
  if (t.engine === "windscribe") setEP("ws", { loc: t.loc || (t.cc ? windscribe.locations().find((l) => l.cc === t.cc)?.id : null) || null });
  if (t.engine === "geph") setEP("geph", { exit: t.cc ? { cc: t.cc } : null });
  if (t.engine === "psiphon" || t.engine === "psiwarp") setEP("pow", { region: t.cc || "" });
  if (!(engineSel() === "auto" && t.engine === "xray" && !t.serverId)) setEngine(t.engine);
  toast("در حال اتصال با " + engineName(t.engine) + (t.cc ? " · " + countryName(t.cc) : ""));
  if (C.state === "on" || C.state === "connecting") await disconnect(false);
  connect();
}

/** Which engines can exit in a country. */
function enginesFor(cc) {
  const out = [];
  if (S.servers().some((s) => S.ccOf(s) === cc)) out.push("xray");
  if (windscribe.locations().some((l) => l.cc === cc)) out.push("windscribe");
  if (geph.get() && geph.exits().some((e) => e.cc === cc)) out.push("geph");
  if (present.psiphon && PSIPHON_REGIONS.includes(cc)) out.push("psiphon");
  return out;
}
function allCountries(filter) {
  const m = new Map();
  const add = (cc, eng) => { if (!cc) return; if (!m.has(cc)) m.set(cc, new Set()); m.get(cc).add(eng); };
  if (!filter || filter === "xray") S.servers().forEach((s) => add(S.ccOf(s), "xray"));
  if (!filter || filter === "windscribe") windscribe.locations().forEach((l) => add(l.cc, "windscribe"));
  if ((!filter || filter === "geph") && geph.get()) geph.exits().forEach((e) => add(e.cc, "geph"));
  if ((!filter || filter === "psiphon") && present.psiphon) PSIPHON_REGIONS.forEach((r) => add(r, "psiphon"));
  const groups = S.groupByCountry(S.servers());
  const best = new Map(groups.map((g) => [g.cc, g]));
  return [...m.entries()].map(([cc, e]) => ({ cc, engines: [...e], g: best.get(cc) || { list: [], best: null } }))
    .sort((a, b) => (a.g.best ?? 1e9) - (b.g.best ?? 1e9) || countryName(a.cc).localeCompare(countryName(b.cc), "fa"));
}

export default function serversPage() {
  let tab = load("srv.tab", "fast"), q = "", engF = null, expanded = null, sortPing = true, progress = null;
  const el = h("div", { class: "page" });
  const list = h("div");
  const search = h("input", { placeholder: "جست‌وجوی کشور یا کانفیگ" });
  search.addEventListener("input", () => { q = search.value.trim().toLowerCase(); paintList(); });
  const matches = (cc, text = "") => !q || countryName(cc).toLowerCase().includes(q) || (cc || "").toLowerCase() === q || text.toLowerCase().includes(q);
  const tabs = h("div", { class: "card", style: { display: "flex", padding: "6px", marginTop: "10px" } });
  const TABS = [["fast", "پرسرعت‌ها"], ["all", "همه"], ["private", "اشتراک خصوصی"], ["fav", "علاقه‌مندی‌ها"], ["recent", "اخیر"]];
  const paintTabs = () => { tabs.innerHTML = ""; for (const [id, t] of TABS) tabs.append(h("button", { style: { flex: 1, borderRadius: "14px", padding: "10px 2px", fontSize: ".86em", fontWeight: tab === id ? 700 : 500, color: tab === id ? "var(--accent)" : "var(--dim)", background: tab === id ? "var(--tint)" : "transparent" }, onclick: () => { tab = id; localStorage.setItem("sp2.srv.tab", JSON.stringify(id)); paintTabs(); paintList(); } }, t)); };
  const fabLabel = h("span", null, "پینگ همه");
  const fab = h("div", { class: "fabwrap" }, h("button", { class: "fab", onclick: () => pingNow() }, h("span", { style: { display: "contents" }, html: icon("speed", 22) }), fabLabel));
  el.append(header("سرورها و کانفیگ‌ها", { actions: [hbtn("add", () => addMenu(), "افزودن", true)] }),
    h("div", { class: "search" }, h("span", { style: { display: "contents" }, html: icon("search", 20) }), search), tabs, list, h("div", { style: { height: "84px" } }), fab);

  async function pingNow() {
    if (S.isTesting()) return toast("در حال پینگ گرفتن…");
    if (!S.servers().length) return toast("اول کانفیگ اضافه کنید");
    if (C.state === "on" || C.state === "connecting") toast("پینگ از کنار تونل گرفته می‌شود");
    progress = [0, Math.min(600, S.servers().length)]; fabLabel.textContent = "در حال پینگ…";
    await S.pingAll(null, (d, t) => { progress = [d, t]; fabLabel.textContent = `${fa(d)}/${fa(t)}`; });
    progress = null; fabLabel.textContent = "پینگ همه"; toast(fa(S.healthy().length) + " سرور سالم");
  }

  function serverRow(s, active) {
    const cc = S.ccOf(s);
    return h("div", { class: "route" + (active ? " sel" : ""), onclick: () => applyTarget({ engine: "xray", serverId: s.id, cc }) },
      flagImg(cc, "flag sm"), h("div", { class: "tx" }, h("div", { class: "n ltr", style: { textAlign: "start" } }, s.name), h("div", { class: "e" }, [cc ? countryName(cc) : "", "Xray", s.proto.toUpperCase()].filter(Boolean).join(" · "))),
      pingEl(s.ping), h("button", { class: "ibtn", title: "مدیریت", html: icon("more", 20), onclick: (e) => { e.stopPropagation(); serverMenu(s); } }));
  }
  function serverMenu(s) {
    sheet(s.name, [
      { icon: "power", title: "اتصال با این کانفیگ", onClick: () => applyTarget({ engine: "xray", serverId: s.id, cc: S.ccOf(s) }) },
      { icon: "copy", title: "کپی کانفیگ", onClick: () => copyText(s.raw, "کانفیگ کپی شد") },
      { icon: "qr", title: "نمایش QR", onClick: () => showQr(s.name, s.raw) },
      { icon: "build", title: "ویرایش نام", onClick: async () => { const n = await prompt("نام کانفیگ", "", s.name); if (n) S.renameServer(s.id, n); } },
      { icon: "del", title: "حذف", onClick: async () => { if (await confirmBox(`حذف «${s.name}»؟`, "این کانفیگ از کامپیوتر حذف می‌شود.", "حذف", true)) { S.removeServer(s.id); toast("کانفیگ حذف شد"); } } },
    ]);
  }

  function paintList() {
    list.innerHTML = "";
    const xs = S.xsel();
    if (tab === "fast") {
      const rows = S.healthy().filter((s) => matches(S.ccOf(s), s.name));
      const measured = S.servers().filter((s) => s.ping != null).length;
      const lastT = Math.max(0, ...S.servers().map((s) => s.tested || 0));
      list.append(h("div", { class: "sec2", style: { marginTop: "18px" } }, "مرتب بر اساس پینگ", h("span", { class: "end" }, fa(measured) + " سرور" + (lastT ? " · " + timeAgo(lastT) : ""))));
      if (!rows.length) list.append(card(h("div", { class: "empty" }, S.isTesting() ? "در حال پینگ گرفتن…" : S.servers().length ? "هنوز سروری اندازه‌گیری نشده. «پینگ همه» را بزنید." : "کانفیگی ندارید. با + کانفیگ یا لینک اشتراک اضافه کنید، یا «کانفیگ‌های رایگان» را بگیرید.")));
      else { const c = card(); rows.slice(0, 150).forEach((s) => { const r = serverRow(s, xs.kind === "server" && xs.id === s.id); r.querySelector(".ibtn").before(star("cc:" + S.ccOf(s))); c.append(r); }); list.append(c); }
      return;
    }
    if (tab === "all") {
      const opts = [{ id: null, label: "همه موتورها" }, { id: "xray", label: "Xray" }, { id: "windscribe", label: "Windscribe" }, { id: "geph", label: "Geph" }, { id: "psiphon", label: "Psiphon" }];
      list.append(h("div", { style: { marginTop: "12px" } }, chips(opts, engF, (v) => { engF = v; paintList(); }, "soft")));
      if (engF && engF !== "xray") list.append(h("div", { class: "card", style: { marginTop: "10px" } }, row({ icon: "bolt", t1: "خودکار · " + engineName(engF), t2: "بدون کشور ثابت؛ سریع‌ترین خروجی همین موتور", onClick: () => applyTarget({ engine: engF, cc: "" }) })));
      const best = S.healthy()[0];
      if (best && (!engF || engF === "xray")) list.append(h("div", { class: "card", style: { marginTop: "10px" } }, h("div", { class: "row", onclick: () => applyTarget({ engine: "xray", serverId: best.id, cc: S.ccOf(best) }) },
        h("span", { class: "ic", html: icon("rocket", 24) }), h("div", { class: "tx" }, h("div", { class: "t2", style: { marginTop: 0 } }, "سریع‌ترین سرور"), h("div", { class: "t1" }, (S.ccOf(best) ? countryName(S.ccOf(best)) + " · " : "") + best.name)), pingEl(best.ping))));
      list.append(h("div", { class: "sec2" }, "کشورها", h("span", { class: "end acc", html: icon("sort", 16) + " مرتب‌سازی: پینگ" })));
      const cs = allCountries(engF).filter((c) => matches(c.cc));
      if (!cs.length) list.append(card(h("div", { class: "empty" }, engF === "windscribe" ? "وارد حساب Windscribe شوید تا مکان‌های رایگان اضافه شوند." : engF === "geph" ? "حساب Geph بسازید تا کشورها بیایند." : "کشوری نیست. با + کانفیگ اضافه کنید.")));
      for (const c of cs) list.append(countryCard(c));
      return;
    }
    if (tab === "private") {
      const subs = S.subs().filter((s) => s.id !== "free");
      list.append(h("div", { class: "sec2", style: { marginTop: "18px" } }, "کانفیگ‌ها و اشتراک‌های من", h("button", { class: "chip on", style: { height: "36px", marginInlineStart: "auto" }, onclick: () => addMenu() }, "+ افزودن")));
      list.append(chips([{ id: "p", label: "مرتب‌سازی: کمترین پینگ" }, { id: "a", label: "ترتیب افزودن" }], sortPing ? "p" : "a", (v) => { sortPing = v === "p"; paintList(); }, "soft"));
      list.append(h("div", { class: "btnrow", style: { marginTop: "8px" } },
        subs.length ? btn("به‌روزرسانی همه", async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = "در حال به‌روزرسانی…"; const n = await S.refreshAllSubs(); toast(fa(subs.length) + " اشتراک به‌روز شد · " + fa(n) + " کانفیگ"); paintList(); }, "ghost sm", "refresh") : null,
        S.servers().length ? btn("کپی همه", () => copyText(S.servers().map((s) => s.raw).join("\n"), fa(S.servers().length) + " کانفیگ کپی شد"), "ghost sm", "copy") : null,
        S.servers().length ? btn("حذف همه", async () => { if (await confirmBox(`حذف ${fa(S.servers().length)} کانفیگ؟`, "همه‌ی کانفیگ‌ها و اشتراک‌ها از این کامپیوتر حذف می‌شوند.", "حذف", true)) { S.setSubs([]); S.clearServers(); toast("حذف شد"); } }, "bad sm", "del") : null));
      const sorter = (l) => (sortPing ? l.slice().sort((a, b) => (a.ping > 0 ? a.ping : 1e9) - (b.ping > 0 ? b.ping : 1e9)) : l);
      for (const sub of subs) {
        const mine = S.servers().filter((s) => s.sub === sub.id && matches(S.ccOf(s), s.name));
        const open = expanded === "sub:" + sub.id;
        const c = h("div", { class: "card cty" }, h("div", { class: "head", onclick: () => { expanded = open ? null : "sub:" + sub.id; paintList(); } },
          h("span", { class: "ic", style: { width: "44px", height: "44px", borderRadius: "12px", background: "var(--tint)", color: "var(--accent)", display: "grid", placeItems: "center" }, html: icon("link", 22) }),
          h("div", { class: "tx", style: { flex: 1, minWidth: 0 } }, h("div", { class: "t1" }, sub.name || "اشتراک"), h("div", { class: "t2" }, fa(sub.count || mine.length) + " کانفیگ" + (sub.updated ? " · " + timeAgo(sub.updated) : ""))),
          h("button", { class: "ibtn", html: icon("more", 20), onclick: (e) => { e.stopPropagation(); sheet(sub.name, [
            { icon: "refresh", title: "به‌روزرسانی", onClick: async () => { try { const n = await S.refreshSub(sub.id); toast(`«${sub.name}» به‌روز شد: ${fa(n)} کانفیگ`); } catch (er) { toast("به‌روزرسانی اشتراک ناموفق بود"); } } },
            { icon: "copy", title: "کپی لینک اشتراک", onClick: () => copyText(sub.url, "لینک اشتراک کپی شد") },
            { icon: "qr", title: "نمایش QR", onClick: () => showQr(sub.name, sub.url) },
            { icon: "build", title: "تغییر نام", onClick: async () => { const n = await prompt("نام اشتراک", "", sub.name); if (n) S.setSubs(S.subs().map((x) => (x.id === sub.id ? { ...x, name: n } : x))); } },
            { icon: "del", title: "حذف اشتراک", onClick: async () => { if (await confirmBox(`حذف اشتراک «${sub.name}»؟`, "لینک اشتراک و همه‌ی کانفیگ‌هایش حذف می‌شوند.", "حذف", true)) { S.removeSub(sub.id); toast("اشتراک حذف شد"); } } },
          ]); } }),
          h("span", { html: icon(open ? "expandLess" : "expand", 22), style: { color: "var(--dim)" } })));
        if (open) { const r = h("div", { class: "routes" }); sorter(mine).slice(0, 300).forEach((s) => r.append(serverRow(s, xs.kind === "server" && xs.id === s.id))); c.append(r); }
        list.append(c);
      }
      const manual = sorter(S.servers().filter((s) => !s.sub && matches(S.ccOf(s), s.name)));
      const free = S.servers().filter((s) => s.sub === "free");
      if (manual.length) { list.append(sec("کانفیگ‌های تکی")); const c = card(); manual.forEach((s) => c.append(serverRow(s, xs.kind === "server" && xs.id === s.id))); list.append(c); }
      if (free.length) list.append(note(`${fa(free.length)} کانفیگ رایگان عمومی هم هست (در «همه» و «پرسرعت‌ها»). `), btn("حذف کانفیگ‌های رایگان", () => S.clearServers((s) => s.sub === "free"), "ghost sm"));
      if (!manual.length && !subs.length) list.append(card(h("div", { class: "empty" }, "کانفیگی نداری. با + از کلیپ‌بورد، فایل، تصویر QR یا لینک اشتراک اضافه کن.")));
      return;
    }
    if (tab === "fav") {
      const f = S.favs().filter((k) => k.startsWith("cc:")).map((k) => k.slice(3)).filter((cc) => cc && matches(cc));
      if (!f.length) { list.append(h("div", { style: { marginTop: "14px" } }, card(h("div", { class: "empty" }, "کشوری را با ستاره علاقه‌مندی کن تا اینجا بیاید.")))); return; }
      const groups = new Map(S.groupByCountry(S.servers()).map((g) => [g.cc, g]));
      for (const cc of f) list.append(countryCard({ cc, engines: enginesFor(cc), g: groups.get(cc) || { list: [], best: null } }));
      return;
    }
    if (tab === "recent") {
      const r = S.recents();
      if (!r.length) { list.append(h("div", { style: { marginTop: "14px" } }, card(h("div", { class: "empty" }, "هنوز اتصالی ثبت نشده.")))); return; }
      const c = h("div", { class: "card", style: { marginTop: "14px" } });
      for (const x of r) c.append(h("div", { class: "row", onclick: async () => { const { applyRecent } = await import("./home.js"); applyRecent(x); if (C.state === "on" || C.state === "connecting") await disconnect(false); connect(); } },
        x.cc && x.cc !== "IR" ? flagImg(x.cc) : h("span", { class: "ic", html: icon(ENGINE[x.engine]?.icon || "globe", 22) }),
        h("div", { class: "tx" }, h("div", { class: "t1" }, x.cc && x.cc !== "IR" && x.engine !== "direct" ? countryName(x.cc) : x.name || "خودکار"), h("div", { class: "t2" }, timeAgo(x.t) + " · موتور " + engineName(x.engine)))));
      list.append(c);
    }
  }

  function countryCard(c) {
    const open = expanded === c.cc;
    const card_ = h("div", { class: "card cty" });
    card_.append(h("div", { class: "head", onclick: () => { expanded = open ? null : c.cc; paintList(); } },
      flagImg(c.cc), h("div", { style: { flex: 1, minWidth: 0 } }, h("div", { class: "t1" }, countryName(c.cc)), h("div", { class: "t2" }, [c.g.list.length ? fa(c.g.list.length) + " مسیر" : "", c.engines.map(engineName).join("، ")].filter(Boolean).join(" · "))),
      c.g.best ? pingEl(c.g.best) : null, star("cc:" + c.cc), h("span", { html: icon(open ? "expandLess" : "expand", 22), style: { color: "var(--dim)" } })));
    if (open) {
      const r = h("div", { class: "routes" });
      const xs = S.xsel();
      for (const eng of c.engines) r.append(h("div", { class: "route", onclick: () => applyTarget({ engine: eng, cc: c.cc }) },
        h("span", { class: "acc", html: icon(ENGINE[eng].icon, 22) }), h("div", { class: "tx" }, h("div", { class: "n" }, "اتصال با " + engineName(eng)), h("div", { class: "e" }, eng === "xray" ? "سریع‌ترین کانفیگ این کشور" : "خروجی " + countryName(c.cc))), h("span", { html: icon("chev", 20), class: "dim" })));
      c.g.list.slice(0, 60).forEach((s) => r.append(serverRow(s, xs.kind === "server" && xs.id === s.id)));
      if (engineSel() === "windscribe" || c.engines.includes("windscribe")) windscribe.locations().filter((l) => l.cc === c.cc).forEach((l) => r.append(h("div", { class: "route" + (EP("ws").loc === l.id ? " sel" : ""), onclick: () => applyTarget({ engine: "windscribe", cc: c.cc, loc: l.id }) },
        h("span", { class: "acc", html: icon("wind", 20) }), h("div", { class: "tx" }, h("div", { class: "n" }, l.city + (l.nick ? " · " + l.nick : "")), h("div", { class: "e" }, "Windscribe")))));
      card_.append(r);
    }
    return card_;
  }

  async function importText(text) {
    text = String(text || "").trim();
    if (!text) return toast("متنی برای وارد کردن پیدا نشد");
    if (/^https?:\/\/\S+$/i.test(text)) { try { const n = await S.addSub(text); toast(`اشتراک اضافه شد: ${fa(n)} کانفیگ`); tab = "private"; paintTabs(); paintList(); } catch (e) { toast(errText(e)); } return; }
    const r = S.addFromText(text);
    toast(r.added ? fa(r.added) + " کانفیگ اضافه شد" : r.total ? "این کانفیگ‌ها قبلاً اضافه شده‌اند" : "کانفیگ معتبری پیدا نشد");
  }
  function addMenu() {
    sheet("افزودن کانفیگ", [
      { icon: "paste", title: "از کلیپ‌بورد", sub: "لینک vless، vmess، trojan، ss یا لینک اشتراک", onClick: async () => importText(await readClipboard()) },
      { icon: "link", title: "لینک اشتراک (Subscription)", sub: "چند کانفیگ با یک لینک؛ با «به‌روزرسانی» تازه می‌شود", onClick: async () => { const u = await prompt("لینک اشتراک", "", "", { mono: true, placeholder: "https://…" }); if (u) importText(u); } },
      { icon: "code", title: "وارد کردن دستی", sub: "یک یا چند لینک را بچسبانید", onClick: async () => { const t = await prompt("کانفیگ‌ها", "هر لینک در یک خط", "", { multiline: true, mono: true }); if (t) importText(t); } },
      { icon: "folder", title: "از فایل", sub: "فایل txt یا اشتراک ذخیره‌شده", onClick: async () => { const f = await pickFile(".txt,.conf,.json,*/*"); if (f) importText(f.text); } },
      { icon: "image", title: "از تصویر QR", sub: "عکس یا اسکرین‌شات کد QR", onClick: async () => { const f = await pickFile("image/*", true); if (!f) return; try { const r = await invoke("qr_decode", { b64: f.dataUrl.split(",")[1] }); r.length ? importText(r.join("\n")) : toast("کد QR در تصویر پیدا نشد"); } catch { toast("کد QR در تصویر پیدا نشد"); } } },
      { icon: "qr", title: "اسکن QR روی صفحه", sub: "کد QR که الان روی صفحه‌ی نمایش است (مثلاً در تلگرام)", onClick: async () => { toast("در حال خواندن صفحه…"); try { const r = await invoke("qr_scan_screen"); r.length ? importText(r.join("\n")) : toast("کد QR روی صفحه پیدا نشد"); } catch { toast("کد QR روی صفحه پیدا نشد"); } } },
      { icon: "download", title: "کانفیگ‌های رایگان", sub: "فهرست عمومی کانفیگ‌ها از GitHub؛ بعد «پینگ همه» را بزنید", onClick: async () => { toast("در حال دریافت…"); const n = await S.fetchFree(); toast(n ? fa(n) + " کانفیگ رایگان اضافه شد" : "دریافت نشد یا تکراری بود"); } },
    ]);
  }
  paintTabs(); paintList();
  onDispose(S.onServers(() => { if (!document.activeElement || document.activeElement !== search) paintList(); else paintList(); }));
  return el;
}

export async function showQr(title, text) {
  let svg = "";
  try { svg = await invoke("qr_svg", { text }); } catch { return copyText(text, "QR ساخته نشد؛ متن کپی شد"); }
  dialog({ title, body: h("div", null, h("div", { class: "qr", html: svg }), h("div", { class: "code ltr", style: { marginTop: "10px", maxHeight: "90px", overflow: "auto", fontSize: ".78em" } }, text)), ok: "کپی", cancel: "بستن" }).then((v) => { if (v) copyText(text); });
}
