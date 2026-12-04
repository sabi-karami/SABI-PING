// SABI PING Desktop — «موتورها» tab and every engine settings page (EnginesScreen.kt and the engine panels).
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, fa, toast, dialog, confirmBox, prompt, pickFile, copyText, countryName, flagImg, invoke, http, sleep, load, save } from "../core.js";
import { ENGINES, ENGINE, engineName, PSIPHON_REGIONS, WARP_ENDPOINTS, DIRECT_PRESETS, errText } from "../data.js";
import { C, onConn, engineSel, setEngine, autoOrder, autoOn, unavailable, present, P, setP, EP, setEP } from "../conn.js";
import { warp, parseWgConf, windscribe, WsError, wsErrorFa, geph, normalizeSecret, formatSecret } from "../accounts.js";
import { firefox } from "../firefox.js";
import { router, onDispose, header, card, sec, note, row, sw, swRow, seg, chips, btn, radio, badge, field, lbl, progress, spinner } from "../ui.js";

const busyNow = () => C.state === "on" || C.state === "connecting";
function pick(id) {
  if (busyNow() && engineSel() !== id) { toast("برای تغییر موتور، اول اتصال را قطع کنید"); return false; }
  setEngine(id); return true;
}
const subPage = (title, subtitle, ...body) => h("div", { class: "page" }, header(title), subtitle ? h("div", { class: "psub", style: { marginTop: "-6px" } }, subtitle) : null, ...body);
const group = (title, ...kids) => [title ? sec(title) : null, card(...kids)];

// ───────────── tab ─────────────
export default function engines() {
  const el = h("div", { class: "page" });
  const paint = () => {
    el.innerHTML = "";
    const sel = engineSel(), on = C.state === "on";
    el.append(h("div", { class: "ptitle" }, "موتورها"),
      h("div", { class: "psub" }, "موتور، راهی است که صابی پینگ از فیلتر عبور می‌کند. اگر مطمئن نیستید Auto را نگه دارید."));
    const chain = autoOrder().filter((x) => autoOn()[x] && !ENGINE[x]?.android).map(engineName).join("  →  ");
    el.append(h("div", { class: "card", style: sel === "auto" ? { outline: "1.5px solid var(--tint2)" } : null },
      h("div", { class: "auto", onclick: () => { pick("auto"); paint(); } }, radio(sel === "auto"),
        h("span", { class: "ai", html: icon("sparkle", 30) }),
        h("div", { class: "tx", style: { flex: 1 } }, h("div", { class: "t1" }, h("span", { class: "ltr" }, "Auto"), " ", badge("پیشنهادی"), on && sel === "auto" ? [" ", badge("متصل")] : null),
          h("div", { class: "t2" }, "موتورها را به ترتیب امتحان می‌کند و بهترین را برای هر شبکه به خاطر می‌سپارد"))),
      h("div", { class: "order", onclick: () => router.go("eng/auto") }, h("span", { class: "acc", html: icon("tune", 20) }),
        h("div", { style: { flex: 1 } }, h("div", { class: "ttl" }, "ترتیب و گزینه‌های Auto"), h("div", { class: "seq ltr", style: { textAlign: "start" } }, chain || "هیچ موتوری در Auto نیست")),
        h("span", { class: "faint", html: icon("chev", 22) }))));
    el.append(sec("انتخاب دستی"));
    const list = card();
    for (const e of ENGINES) {
      const s = sel === e.id, running = on && sel !== "auto" && C.engine === e.id, why = unavailable(e.id);
      list.append(h("div", { class: "eng" + (e.android ? " dis" : ""), style: s ? { background: "color-mix(in srgb, var(--accent) 6%, var(--surface))" } : null, onclick: () => { if (pick(e.id)) paint(); } },
        radio(s), h("span", { class: "ei", style: { color: s ? "var(--accent)" : "var(--dim)" }, html: icon(e.icon, 22) }),
        h("div", { class: "tx" }, h("div", { class: "t1" }, h("span", { class: "ltr" }, e.name), running ? [" ", badge("متصل")] : null, why === "NO_ENGINE" ? [" ", badge("نصب نیست", "gray")] : null),
          h("div", { class: "t2" }, e.sub)),
        h("button", { class: "ibtn gear", title: "تنظیمات " + e.name, onclick: (ev) => { ev.stopPropagation(); router.go("eng/" + e.settings); }, html: icon("gear", 22) })));
    }
    el.append(list);
    el.append(sec("هوشمندی و ابزارها"), card(
      row({ icon: "sparkle", t1: "Flux", t2: "کشور و نسخه‌ی IP را بگویید؛ Flux بهترین کانفیگ را برای هر شبکه انتخاب می‌کند", onClick: () => router.go("flux") }),
      row({ icon: "radar", t1: "اسکنر آی‌پی تمیز", t2: "آی‌پی‌های سالم کلودفلر روی همین شبکه، برای کانفیگ‌های CDN", onClick: () => router.go("cleanip") }),
      row({ icon: "game", t1: "DNS بازی", t2: "سریع‌ترین DNS؛ فقط DNS از صابی پینگ می‌گذرد و پینگ بازی پایین می‌ماند", onClick: () => router.go("gamedns") })));
  };
  paint();
  let ls = C.state; onDispose(onConn(() => { if (C.state !== ls) { ls = C.state; paint(); } }));
  return el;
}

// ───────────── Auto settings ─────────────
export function autoSettings() {
  const el = h("div");
  const paint = () => {
    el.innerHTML = "";
    const order = autoOrder(), on = autoOn();
    const ol = h("div", { class: "card olist" });
    order.forEach((id, i) => {
      const e = ENGINE[id];
      const mv = (d) => { const o = order.slice(); const j = Math.max(0, Math.min(o.length - 1, i + d)); if (j === i) return; o.splice(i, 1); o.splice(j, 0, id); save("auto.order", o); paint(); };
      ol.append(h("div", { class: "row static" }, h("span", { class: "num" }, fa(i + 1)), h("span", { class: "ei", style: { color: "var(--dim)" }, html: icon(e.icon, 22) }),
        h("div", { class: "tx" }, h("div", { class: "t1 ltr", style: { textAlign: "start" } }, e.name), e.android ? h("div", { class: "t2" }, "فقط اندروید؛ در ویندوز رد می‌شود") : unavailable(id) === "NEEDS_LOGIN" ? h("div", { class: "t2" }, "اول وارد حساب شوید") : unavailable(id) === "NO_GEPH" ? h("div", { class: "t2" }, "حساب Geph ساخته نشده") : null),
        h("button", { class: "ibtn", title: "بالا", style: { opacity: i === 0 ? .3 : 1 }, onclick: () => mv(-1), html: icon("up", 22) }),
        h("button", { class: "ibtn", title: "پایین", style: { opacity: i === order.length - 1 ? .3 : 1 }, onclick: () => mv(1), html: icon("down", 22) }),
        sw(on[id], (v) => { const o = load("auto.on", {}); o[id] = v; save("auto.on", o); })));
    });
    el.append(subPage("تنظیمات Auto", "ترتیب امتحان موتورها و رفتار هنگام قطعی",
      card(swRow({ icon: "sparkle", t1: "Auto روشن باشد", t2: "با هر اتصال، بهترین موتور به‌صورت خودکار انتخاب می‌شود", value: engineSel() === "auto", onChange: (v) => { if (!pick(v ? "auto" : autoOrder().find((x) => !unavailable(x)) || "xray")) paint(); } })),
      sec("ترتیب امتحان"), ol, note("موتورهای خاموش در Auto امتحان نمی‌شوند. با فلش‌ها ترتیب را عوض کنید."),
      sec("گزینه‌ها"), card(
        swRow({ icon: "sync", t1: "حافظه‌ی موتور برای هر شبکه", t2: "موتوری که روی هر وای‌فای یا شبکه وصل شده، اول امتحان می‌شود", value: P().memory, onChange: (v) => setP({ memory: v }) }),
        swRow({ icon: "refresh", t1: "اتصال مجدد خودکار", t2: "اگر تست واقعی تونل چند بار پشت‌سرهم شکست بخورد، دوباره وصل می‌شود", value: P().reconnect, onChange: (v) => setP({ reconnect: v }) })),
      h("div", { style: { marginTop: "12px" } }, btn("پاک کردن حافظه‌ی شبکه‌ها", () => { save("netmem", {}); toast("حافظه‌ی موتور پاک شد"); }, "ghost sm"))));
  };
  paint();
  return el;
}

// ───────────── Xray ─────────────
export function xraySettings() {
  const x = EP("xray", { top: 8 });
  const top = seg([{ id: 1, label: "۱" }, { id: 4, label: "۴" }, { id: 8, label: "۸" }, { id: 16, label: "۱۶" }].map((o) => ({ ...o, id: String(o.id) })), String(x.top), (v) => setEP("xray", { top: +v }), true);
  return subPage("تنظیمات Xray", "کانفیگ و اشتراک · VLESS، VMess، Trojan، Reality، Shadowsocks",
    ...group("کانفیگ‌ها", row({ icon: "server", t1: "سرورها و کانفیگ‌ها", t2: "افزودن کانفیگ و اشتراک، پینگ و انتخاب", onClick: () => router.go("servers") }),
      row({ icon: "share", t1: "اشتراک‌گذاری کانفیگ‌ها", t2: "کپی، QR یا ذخیره‌ی لینک کانفیگ و اشتراک", onClick: () => router.go("share") })),
    sec("مکان هوشمند"), h("div", { class: "card cardpad" }, h("div", { class: "t1", style: { fontSize: "1em" } }, "تعداد سرور سالم در هر اتصال"),
      h("div", { class: "t2", style: { marginBottom: "10px" } }, "سریع‌ترین‌ها با هم به Xray داده می‌شوند و اگر یکی افتاد، بعدی جایش را می‌گیرد"), top),
    sec("مسیریابی"), card(
      swRow({ icon: "flag", t1: "سایت‌های ایرانی مستقیم", t2: "سایت‌ها و آی‌پی‌های ایران بدون تونل باز می‌شوند", value: P().bypassIran, onChange: (v) => setP({ bypassIran: v }) }),
      swRow({ icon: "block", t1: "مسدود کردن QUIC", t2: "مرورگرها به‌جای HTTP/3 از TCP استفاده می‌کنند؛ گاهی پایدارتر است", value: P().blockQuic, onChange: (v) => setP({ blockQuic: v }) })),
    note("تغییرات از اتصال بعدی اعمال می‌شن"));
}

// ───────────── WARP / Psiphon (PoW) ─────────────
export function powSettings() {
  const el = h("div");
  const paint = () => {
    el.innerHTML = "";
    const p = EP("pow", { endpoint: "auto", region: "" }), a = warp.get();
    const acct = card(
      a ? row({ icon: "key", t1: a.source === "conf" ? "کانفیگ WireGuard واردشده" : "حساب WARP رایگان", t2: (a.addresses || []).join(" · ") + (a.license ? " · " + a.license : ""), end: badge("آماده") })
        : row({ icon: "key", t1: "حساب WARP هنوز ساخته نشده", t2: "با اولین اتصال خودکار ساخته می‌شود" }),
      row({ icon: "add", t1: a ? "ساخت حساب تازه" : "ساخت حساب WARP", t2: "ثبت رایگان در Cloudflare (از طریق تونل اگر روشن باشد)", onClick: async () => { toast("در حال ثبت حساب WARP…"); try { await warp.register(); toast("حساب WARP ساخته شد"); paint(); } catch (e) { toast(errText(e)); } } }),
      row({ icon: "folder", t1: "وارد کردن فایل .conf", t2: "WireGuard یا WARP+ خودتان (wgcf، 1.1.1.1)", onClick: async () => {
        const f = await pickFile(".conf,.txt"); if (!f) return;
        const spec = parseWgConf(f.text); if (!spec) return toast("فایل کانفیگ WireGuard نبود");
        save("warp", { ...spec, source: "conf", created: Date.now() }); toast("کانفیگ وارد شد"); paint();
      } }),
      a ? row({ icon: "del", t1: "حذف حساب", bad: true, onClick: async () => { if (await confirmBox("حذف حساب WARP؟", "حساب فعلی از این کامپیوتر پاک می‌شود.", "حذف", true)) { warp.clear(); paint(); } } }) : null);
    const eps = h("div", { class: "card" });
    for (const ep of ["auto", ...WARP_ENDPOINTS]) eps.append(h("div", { class: "row", onclick: () => { setEP("pow", { endpoint: ep }); paint(); } }, radio(p.endpoint === ep),
      h("div", { class: "tx" }, h("div", { class: "t1" + (ep === "auto" ? "" : " ltr"), style: { textAlign: "start", fontSize: "1em" } }, ep === "auto" ? "خودکار" : ep), ep === "auto" ? h("div", { class: "t2" }, "اگر یکی جواب نداد، بعدی امتحان می‌شود") : null)));
    eps.append(h("div", { class: "row", onclick: async () => { const v = await prompt("Endpoint دلخواه", "IP:پورت", p.endpoint !== "auto" && !WARP_ENDPOINTS.includes(p.endpoint) ? p.endpoint : "", { mono: true, placeholder: "162.159.192.1:2408" }); if (v) { setEP("pow", { endpoint: v }); paint(); } } },
      radio(p.endpoint !== "auto" && !WARP_ENDPOINTS.includes(p.endpoint)), h("div", { class: "tx" }, h("div", { class: "t1", style: { fontSize: "1em" } }, "مقدار دلخواه"), p.endpoint !== "auto" && !WARP_ENDPOINTS.includes(p.endpoint) ? h("div", { class: "t2 ltr", style: { textAlign: "start" } }, p.endpoint) : null)));
    const reg = h("div", { class: "card" });
    for (const r of ["", ...PSIPHON_REGIONS]) reg.append(h("div", { class: "row", onclick: () => { setEP("pow", { region: r }); paint(); } }, radio(p.region === r),
      r ? flagImg(r, "flag sm") : h("span", { class: "ic plain", html: icon("globe", 22) }), h("div", { class: "tx" }, h("div", { class: "t1", style: { fontSize: "1em" } }, r ? countryName(r) : "خودکار (سریع‌ترین)"))));
    el.append(subPage("Cloudflare WARP و Psiphon", "WARP تونل WireGuard کلودفلر است و Psiphon شبکه‌ی مقاوم Psiphon",
      sec("خروجی"), card(
        ...["warp", "psiphon", "psiwarp"].map((id) => row({ icon: ENGINE[id].icon, t1: ENGINE[id].name, t2: { warp: "ترافیک مستقیم از WARP خارج می‌شود و Psiphon خاموش می‌ماند.", psiphon: "Psiphon بدون WARP وصل می‌شود. سبک‌تر، ولی عبور از DPI سخت‌تر.", psiwarp: "ترافیک از WARP وارد Psiphon می‌شود؛ کندتر اما در فیلترینگ سنگین پایدارتر." }[id], end: radio(engineSel() === id), onClick: () => { if (pick(id)) paint(); } }))),
      present.psiphon ? null : note("موتور Psiphon در این نسخه پیدا نشد."),
      sec("حساب WARP"), acct,
      sec("Endpoint (نقطه‌ی ورود WARP)"), eps,
      sec("کشور خروجی Psiphon"), note("WARP از نزدیک‌ترین مرکز کلودفلر خارج می‌شود و کشورش قابل انتخاب نیست"), reg));
  };
  paint();
  return el;
}

// ───────────── Tor ─────────────
export function torSettings() {
  const el = h("div");
  const paint = () => {
    el.innerHTML = "";
    const t = EP("tor", { transport: "webtunnel", custom: "" });
    const opts = [
      { id: "webtunnel", t1: "WebTunnel (پیشنهادی)", t2: "پل‌های داخلی WebTunnel؛ شبیه یک سایت HTTPS معمولی" },
      { id: "snowflake", t1: "Snowflake", t2: "از راه داوطلبان WebRTC؛ بدون نیاز به پل" },
      { id: "obfs4", t1: "obfs4", t2: "پل‌های obfs4 داخل Tor Expert Bundle" },
      { id: "custom", t1: "پل‌های خودم", t2: "خطوط Bridge که از Tor یا تلگرام گرفته‌اید" },
      { id: "none", t1: "بدون پل", t2: "اتصال مستقیم به Tor؛ فقط اگر Tor فیلتر نیست" },
    ];
    const lines = String(t.custom || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    const ta = field({ multiline: true, mono: true, value: t.custom, placeholder: "webtunnel 192.0.2.1:443 … url=https://…\nobfs4 1.2.3.4:443 FINGERPRINT cert=… iat-mode=0" });
    ta.addEventListener("change", () => { setEP("tor", { custom: ta.value }); paint(); });
    el.append(subPage("تنظیمات Tor", "بیشترین ناشناسی؛ مسیر چندلایه‌ی Tor از روی پل‌ها",
      present.tor ? null : h("div", { class: "banner" }, h("span", { class: "ic", html: icon("warn", 24) }), h("div", { class: "tx" }, "موتور Tor در این نسخه نیست؛ تا Tor نصب نباشد اتصال برقرار نمی‌شود.")),
      sec("پل‌ها"), card(...opts.map((o) => h("div", { class: "row", onclick: () => { setEP("tor", { transport: o.id }); paint(); } }, radio(t.transport === o.id), h("div", { class: "tx" }, h("div", { class: "t1" }, o.t1), h("div", { class: "t2" }, o.t2))))),
      sec("پل دستی", h("span", { class: "end" }, lines.length ? fa(lines.length) + " پل دستی" : "پل دستی ندارید")),
      h("div", { class: "card cardpad" }, ta,
        h("div", { class: "btnrow", style: { marginTop: "10px" } },
          btn("ذخیره", () => { setEP("tor", { custom: ta.value, transport: ta.value.trim() ? "custom" : t.transport }); toast("پل‌ها ذخیره شد"); paint(); }, "sm"),
          btn("گرفتن پل تازه از Tor (Moat)", async (ev) => {
            const b = ev.currentTarget; b.disabled = true; b.textContent = "در حال گرفتن…";
            try {
              const r = await http("POST", "https://bridges.torproject.org/moat/circumvention/settings", { headers: [["Content-Type", "application/vnd.api+json"]], body: JSON.stringify({ country: "ir", transports: ["webtunnel", "obfs4", "snowflake"] }), proxy: true, timeout: 25 });
              const j = JSON.parse(r.body); const got = [];
              for (const s of j.settings || []) for (const x of s.bridges?.bridge_strings || []) got.push(x);
              if (!got.length) throw "پلی برنگشت";
              setEP("tor", { custom: got.join("\n"), transport: "custom" }); toast(fa(got.length) + " پل تازه گرفته شد"); paint();
            } catch (e) { toast("گرفتن پل ناموفق بود: " + errText(e)); b.disabled = false; b.textContent = "گرفتن پل تازه از Tor (Moat)"; }
          }, "soft sm", "download"))),
      note("خطوط شما اول امتحان می‌شوند. اگر WebTunnel جواب نداد، Snowflake خودکار امتحان می‌شود.")));
  };
  paint();
  return el;
}

// ───────────── Direct ─────────────
export function directSettings() {
  const el = h("div");
  const paint = () => {
    el.innerHTML = "";
    const d = EP("direct", { preset: "auto", udpNoise: false });
    el.append(subPage("تنظیمات Direct", "بدون سرور؛ فقط بسته‌ها طوری فرستاده می‌شوند که فیلتر (DPI) آن‌ها را نشناسد. IP شما عوض نمی‌شود.",
      sec("روش اتصال"), card(...DIRECT_PRESETS.map((o) => h("div", { class: "row", onclick: () => { setEP("direct", { preset: o.id }); paint(); } }, radio(d.preset === o.id), h("div", { class: "tx" }, h("div", { class: "t1" }, o.name), h("div", { class: "t2" }, o.sub))))),
      sec("تنظیمات پیشرفته"), card(
        swRow({ icon: "waves", t1: "ارسال بسته‌های کمکی (UDP noise)", t2: "قبل از هر اتصال UDP چند بسته‌ی تصادفی فرستاده می‌شود", value: !!d.udpNoise, onChange: (v) => setEP("direct", { udpNoise: v }) }),
        swRow({ icon: "block", t1: "مسدود کردن QUIC", t2: "برای سایت‌هایی که روی HTTP/3 گیر می‌کنند", value: P().blockQuic, onChange: (v) => setP({ blockQuic: v }) })),
      note("روش جدید از اتصال بعدی اعمال می‌شود."),
      h("div", { style: { marginTop: "12px" } }, btn("بازنشانی تنظیمات", () => { save("eng.direct", {}); paint(); }, "ghost sm"))));
  };
  paint();
  return el;
}

// ───────────── Firefox VPN (Mozilla IP Protection) ─────────────
const FX_ERR = {
  102: "حسابی با این ایمیل در فایرفاکس نیست", 103: "رمز عبور اشتباه است", 125: "موزیلا موقتاً ورود را محدود کرده؛ چند دقیقه بعد امتحان کنید",
  114: "تلاش‌ها زیاد شد؛ کمی بعد دوباره امتحان کنید", 127: "موزیلا موقتاً ورود را محدود کرده؛ چند دقیقه بعد امتحان کنید",
  142: "موزیلا ورود از این‌جا را نپذیرفت؛ یک بار در سایت accounts.firefox.com وارد شوید", 160: "ورود دومرحله‌ای فعال است؛ کد برنامه‌ی Authenticator را بزنید",
  183: "کد تأیید اشتباه یا منقضی است", 152: "کد تأیید اشتباه است", 110: "نشست منقضی شده؛ دوباره وارد شوید",
};
const FX_CODE_FA = { FX_REACH: "به سرور موزیلا وصل نشد (شبکه یا فیلتر)", FX_BLOCKED: "سرور موزیلا درخواست را رد کرد", FX_UNVERIFIED: "ورود هنوز تأیید نشده؛ کد ایمیل را در صفحه‌ی موزیلا بزنید", NEEDS_LOGIN: "نشست منقضی شد؛ دوباره وارد شوید", FX_INPUT: "ایمیل و رمز را کامل وارد کنید" };
const fxErrFa = (e) => {
  if (e?.errno && FX_ERR[e.errno]) return FX_ERR[e.errno];
  const raw = String(e?.message || e || "").slice(0, 200);
  const fa0 = (e?.code && FX_CODE_FA[e.code]) || errText(e?.code ? e.code + ":" + raw : e);
  return fa0 + (raw && !fa0.includes(raw) ? " — " + raw : "") + (e?.errno ? " (errno " + e.errno + ")" : "");
};
let fxLastErr = "", fxWebState = "";
export function firefoxPage() {
  const el = h("div");
  let busy = false, list = load("fx.list", null)?.list || [];
  /** Mozilla's own sign-in page in an app window (like Android); it hands back a session token. */
  const startWeb = async (firefoxUa) => {
    if (busy) return; busy = true; fxLastErr = ""; fxWebState = "در حال پیدا کردن مسیر به موزیلا…"; paint();
    const ev = window.__TAURI__?.event;
    const offs = [];
    try {
      if (!ev) throw new Error("event API unavailable");
      const mode = await firefox.reach();
      let label = "";
      const done = new Promise((res, rej) => {
        offs.push(ev.listen("fx-session", (e) => {
          const p = e.payload || {};
          if (p.label && label && p.label !== label) return;
          if (p.path === "/done" && p.token) res(p);
          else if (p.path === "/stuck" && firefoxUa) res({ stuck: true });
        }));
        offs.push(ev.listen("fx-closed", (e) => { if (label && e.payload === label) rej(Object.assign(new Error("closed"), { code: "FX_CLOSED" })); }));
      });
      await Promise.all(offs);
      label = await invoke("fx_web_login", { mode, firefoxUa });
      fxWebState = "صفحه‌ی ورود موزیلا باز شد؛ همان‌جا وارد شوید…"; paint();
      const p = await done;
      (await Promise.all(offs)).forEach((u) => u()); offs.length = 0;
      if (p.stuck) { busy = false; fxWebState = ""; return startWeb(false); }
      // Keep Mozilla's window open: if the account asks for an email code, it is typed there.
      fxWebState = "در حال تأیید ورود… اگر صفحه‌ی موزیلا کد تأیید خواست، همان‌جا وارد کنید"; paint();
      try {
        await firefox.webSession(p.token, p.email);
      } catch (e2) {
        if (e2?.code === "FX_UNVERIFIED") firefox.forget();
        throw e2;
      } finally {
        await invoke("fx_web_login_close").catch(() => {});
      }
      toast("وارد شدید؛ Firefox VPN آماده است"); setEngine("firefox");
    } catch (e) {
      if (e?.code !== "FX_CLOSED") fxLastErr = fxErrFa(e);
    }
    for (const u of await Promise.all(offs).catch(() => [])) try { u(); } catch {}
    busy = false; fxWebState = ""; paint();
  };
  const paint = () => {
    el.innerHTML = "";
    const a = firefox.get(), f = EP("fx", { cc: "", protocol: "auto", antiFilter: "auto" });
    const body = [];
    if (!a || (!a.refreshToken && !a.accessToken && !a.session)) {
      const em = field({ placeholder: "ایمیل حساب فایرفاکس", mono: true, type: "email" }), pw = field({ placeholder: "رمز عبور", type: "password" });
      const msg = h("div", { class: "t2", style: { marginTop: "8px", color: "var(--bad, #e5484d)", whiteSpace: "pre-wrap" } }, fxLastErr);
      const go = btn("ورود", async () => {
        if (busy) return; busy = true; go.disabled = true; go.textContent = "در حال ورود…"; fxLastErr = "";
        try {
          const r = await firefox.login(em.value, pw.value);
          pw.value = "";
          if (r.verified) { toast("وارد شدید؛ Firefox VPN آماده است"); setEngine("firefox"); }
          else toast(r.method === "totp-2fa" ? "کد برنامه‌ی Authenticator را وارد کنید" : "موزیلا یک کد تأیید به ایمیل‌تان فرستاد");
        } catch (e) { fxLastErr = fxErrFa(e); }
        busy = false; paint();
      });
      const web = btn(fxWebState || "ورود با صفحه‌ی موزیلا (پیشنهادی)", () => startWeb(true));
      if (busy) web.disabled = true;
      body.push(sec("ورود به حساب فایرفاکس"), h("div", { class: "card cardpad" },
        h("div", { class: "t2", style: { marginBottom: "10px" } }, "همان وی‌پی‌ان رایگانِ داخل مرورگر فایرفاکس. صفحه‌ی رسمی ورود موزیلا داخل برنامه باز می‌شود؛ ایمیل، رمز و کد تأیید را همان‌جا بزنید. رمز به برنامه نمی‌رسد و فقط نشست ورود روی همین کامپیوتر نگه داشته می‌شود."),
        web, msg,
        h("div", { style: { display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" } },
          btn("صفحه گیر کرد؟ باز کردن با مرورگر عادی", () => startWeb(false), "ghost sm"),
          busy ? btn("بستن صفحه‌ی ورود", () => invoke("fx_web_login_close").catch(() => {}), "ghost sm") : null),
        h("details", { style: { marginTop: "14px" } }, h("summary", { class: "t2", style: { cursor: "pointer" } }, "ورود با ایمیل و رمز (روش قدیمی)"),
          h("div", { style: { marginTop: "10px" } }, em, h("div", { style: { height: "8px" } }), pw, h("div", { style: { height: "12px" } }), go)),
        h("div", { class: "t2", style: { marginTop: "10px" } }, "اگر سایت موزیلا باز نمی‌شود، اول با یک موتور دیگر (مثلاً WARP یا Psiphon) وصل شوید و بعد وارد شوید. حساب ندارید؟ ",
          h("a", { href: "#", class: "acc", onclick: (ev) => { ev.preventDefault(); invoke("open_url", { url: "https://accounts.firefox.com/signup" }).catch(() => {}); } }, "ساخت حساب رایگان فایرفاکس"))));
    } else if (!a.refreshToken && !a.accessToken && a.verified) {
      // Session confirmed, but the VPN token exchange did not finish (network); retry it.
      const msg = h("div", { class: "t2", style: { marginTop: "8px", color: "var(--bad, #e5484d)", whiteSpace: "pre-wrap" } }, fxLastErr);
      const go = btn("تکمیل ورود", async () => {
        if (busy) return; busy = true; go.disabled = true; go.textContent = "در حال تکمیل…"; fxLastErr = "";
        try { await firefox.finish(); toast("وارد شدید؛ Firefox VPN آماده است"); setEngine("firefox"); } catch (e) { fxLastErr = fxErrFa(e); }
        busy = false; paint();
      });
      body.push(sec("تکمیل ورود"), h("div", { class: "card cardpad" },
        h("div", { class: "t2", style: { marginBottom: "10px" } }, "ورود تأیید شد ولی گرفتن مجوز وی‌پی‌ان از موزیلا کامل نشد. دوباره امتحان کنید."), go, msg,
        h("div", { style: { marginTop: "12px" } }, btn("انصراف", async () => { await firefox.logout(); paint(); }, "ghost sm"))));
    } else if (!a.refreshToken && !a.accessToken) {
      // Signed in but Mozilla wants the emailed / authenticator code first.
      const totp = a.method === "totp-2fa";
      const code = field({ placeholder: totp ? "کد ۶ رقمی Authenticator" : "کد ۶ رقمی ایمیل", mono: true });
      const msg = h("div", { class: "t2", style: { marginTop: "8px", color: "var(--bad, #e5484d)", whiteSpace: "pre-wrap" } }, fxLastErr);
      const go = btn("تأیید", async () => {
        if (busy) return; busy = true; go.disabled = true; go.textContent = "در حال تأیید…"; fxLastErr = "";
        try { await firefox.verify(code.value); toast("وارد شدید؛ Firefox VPN آماده است"); setEngine("firefox"); }
        catch (e) { fxLastErr = fxErrFa(e); }
        busy = false; paint();
      });
      body.push(sec("تأیید ورود"), h("div", { class: "card cardpad" },
        h("div", { class: "t2", style: { marginBottom: "10px" } }, totp ? "ورود دومرحله‌ای روشن است؛ کد برنامه‌ی Authenticator را بزنید." : h("span", null, "موزیلا یک کد تأیید به ", h("b", { class: "ltr" }, a.email), " فرستاد. پوشه‌ی Spam را هم نگاه کنید.")),
        code, h("div", { style: { height: "12px" } }), go, msg,
        h("div", { style: { display: "flex", gap: "8px", marginTop: "12px", flexWrap: "wrap" } },
          totp ? null : btn("ارسال دوباره‌ی کد", async () => { try { await firefox.resend(); toast("کد دوباره فرستاده شد"); } catch (e) { toast(fxErrFa(e)); } }, "ghost sm"),
          btn("انصراف", async () => { await firefox.logout(); paint(); }, "ghost sm"))));
    } else {
      const q = a.quota;
      const gb = (b) => fa((b / 1073741824).toFixed(1).replace(/\.0$/, ""));
      const quota = q && q.max ? `${q.left != null ? gb(q.left) : "?"} از ${gb(q.max)} گیگ مانده` : q && q.left != null ? `${gb(q.left)} گیگ مانده` : "";
      const exp = a.passExp ? new Date(a.passExp * 1000) : null;
      body.push(sec("حساب"), card(
        row({ icon: "person", t1: h("span", { class: "ltr" }, a.email || "حساب فایرفاکس"), t2: "حساب رایگان فایرفاکس" + (quota ? " · " + fa(quota) : "") + (exp && exp > new Date() ? " · مجوز اتصال تا " + fa(exp.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })) : "") }),
        row({ icon: "refresh", t1: busy ? "در حال به‌روزرسانی…" : "به‌روزرسانی حساب و سرورها", t2: "مجوز اتصال، سهمیه و فهرست کشورهای موزیلا را دوباره می‌گیرد", onClick: async () => {
          busy = true; paint();
          try { await firefox.pass({ force: true }); await firefox.status().catch(() => null); list = await firefox.countries(true); toast(fa(list.length) + " کشور Firefox VPN آماده است"); }
          catch (e) { toast(fxErrFa(e)); }
          busy = false; paint(); } }),
        row({ icon: "logout", t1: "خروج از حساب", t2: "نشست فایرفاکس روی این کامپیوتر پاک می‌شود", bad: true, onClick: async () => { await firefox.logout(); if (engineSel() === "firefox") setEngine("auto"); toast("از حساب فایرفاکس خارج شدید"); paint(); } })));
    }
    body.push(sec("پروتکل اتصال"), card(h("div", { class: "cardpad" },
      seg([{ id: "auto", label: "خودکار" }, { id: "h2", label: "HTTP/2" }, { id: "h1", label: "HTTP/1.1" }], f.protocol, (v) => setEP("fx", { protocol: v })),
      h("div", { class: "t2", style: { marginTop: "8px" } }, "مثل خود فایرفاکس: اول HTTP/2، بعد HTTP/1.1. حالتی که روی شبکه‌ی شما جواب داده دفعه‌ی بعد اول امتحان می‌شود."))));
    body.push(sec("ضدفیلتر (HTTPS)"), card(h("div", { class: "cardpad" },
      seg([{ id: "auto", label: "خودکار" }, { id: "none", label: "ساده" }, { id: "record", label: "تکه‌ی TLS" }, { id: "tcp", label: "تکه‌ی TCP" }], f.antiFilter, (v) => setEP("fx", { antiFilter: v })),
      h("div", { class: "t2", style: { marginTop: "8px" } }, "اگر اتصال ساده بسته بود، ClientHello به چند تکه تقسیم می‌شود تا فیلترینگ SNI را رد کند."))));
    const lc = card(h("div", { class: "row", onclick: () => { setEP("fx", { cc: "" }); paint(); } }, radio(!f.cc), h("span", { class: "ic plain", html: icon("bolt", 22) }),
      h("div", { class: "tx" }, h("div", { class: "t1" }, "مکان پیشنهادی موزیلا"), h("div", { class: "t2" }, "نزدیک‌ترین سرور (Anycast)، مثل خود فایرفاکس"))));
    for (const c of list.filter((x) => x.cc !== "REC").sort((x, y) => (!!x.locked - !!y.locked) || countryName(x.cc).localeCompare(countryName(y.cc), "fa"))) {
      lc.append(h("div", { class: "row", onclick: () => { setEP("fx", { cc: c.cc }); paint(); } }, radio(f.cc === c.cc), flagImg(c.cc, "flag sm"),
        h("div", { class: "tx" }, h("div", { class: "t1" }, countryName(c.cc)), h("div", { class: "t2" }, c.locked ? "ممکن است برای حساب رایگان بسته باشد؛ اگر وصل نشد، مکان پیشنهادی امتحان می‌شود" : h("span", { class: "ltr" }, c.servers[0]?.host || "")))));
    }
    body.push(sec(`کشورها (${fa(list.filter((x) => x.cc !== "REC").length)})`), lc);
    if (!list.length) body.push(card(row({ icon: "refresh", t1: "دریافت فهرست کشورها", t2: "از سرور تنظیمات موزیلا (Remote Settings)", onClick: async () => { try { list = await firefox.countries(true); paint(); } catch (e) { toast(fxErrFa(e)); } } })));
    body.push(note("Firefox VPN سرویس موزیلا است و صابی پینگ به آن وابسته نیست؛ سهمیه و کشورهای در دسترس را موزیلا تعیین می‌کند."));
    el.append(subPage("Firefox VPN", "حساب رایگان فایرفاکس خودتان", ...body));
  };
  if (!list.length) firefox.countries().then((l) => { list = l; paint(); }).catch(() => {});
  paint();
  return el;
}

// ───────────── Windscribe ─────────────
export function windscribePage() {
  const el = h("div");
  let busy = false;
  const paint = () => {
    el.innerHTML = "";
    const a = windscribe.get(), w = EP("ws", { loc: null, junk: false });
    const body = [];
    if (!a) {
      const u = field({ placeholder: "نام کاربری" }), pw = field({ placeholder: "رمز عبور", type: "password" });
      const msg = h("div", { class: "t2" });
      const go = btn("ورود", async () => {
        if (busy) return; busy = true; go.disabled = true; go.textContent = "در حال ورود…"; msg.textContent = "";
        try {
          const { token, captcha, puzzle } = await windscribe.authToken(u.value);
          let ans = "";
          if (captcha) { ans = await dialog({ title: "کپچا", body: h("div", null, h("div", { class: "t2" }, "کد داخل تصویر متنی را وارد کنید."), h("pre", { class: "captcha" }, captcha)), input: { placeholder: "پاسخ کپچا", mono: true } }); if (!ans) throw new WsError(0, "لغو شد"); }
          else if (puzzle) throw new WsError(0, "Windscribe کپچای تصویری خواست؛ کمی بعد دوباره امتحان کنید یا فایل .conf وارد کنید.");
          let code = "";
          for (;;) {
            try { await windscribe.login(u.value, pw.value, code, token, ans); break; }
            catch (e) { if (e instanceof WsError && e.code === 1340 && !code) { code = await prompt("ورود دومرحله‌ای", "کد تأیید دومرحله‌ای (۶ رقم)", "", { mono: true }); if (!code) throw e; } else throw e; }
          }
          toast(fa(windscribe.locations().length) + " مکان Windscribe آماده است");
        } catch (e) { msg.textContent = e instanceof WsError ? wsErrorFa(e.code, e.message) : errText(e); }
        busy = false; paint();
      });
      body.push(sec("ورود به حساب Windscribe"), h("div", { class: "card cardpad" },
        h("div", { class: "t2", style: { marginBottom: "10px" } }, "نام کاربری و رمز مستقیم به سرور Windscribe فرستاده می‌شود؛ رمز در برنامه ذخیره نمی‌شود، فقط نشست ورود نگه داشته می‌شود."),
        u, h("div", { style: { height: "8px" } }), pw, h("div", { style: { height: "12px" } }), go, msg,
        h("div", { class: "t2", style: { marginTop: "10px" } }, "حساب ندارید؟ ", h("a", { href: "#", class: "acc", onclick: (e) => { e.preventDefault(); invoke("open_url", { url: "https://windscribe.com/signup" }).catch(() => {}); } }, "ساخت حساب رایگان در windscribe.com"))));
    } else {
      const used = a.max > 0 ? `${(a.used / 1073741824).toFixed(1)} از ${(a.max / 1073741824).toFixed(0)} GB` : "";
      body.push(sec("حساب"), card(
        row({ icon: "person", t1: a.username, t2: (a.premium ? "حساب Pro" : "حساب رایگان") + (used ? " · حجم " + fa(used) : "") }),
        row({ icon: "refresh", t1: busy ? "در حال به‌روزرسانی…" : "به‌روزرسانی مکان‌ها", t2: "فهرست مکان‌های رایگان و کانفیگ WireGuard را دوباره می‌گیرد", onClick: async () => { busy = true; paint(); try { await windscribe.refreshSession(); const l = await windscribe.refreshList(); toast(fa(l.length) + " مکان Windscribe آماده است"); } catch (e) { toast(e instanceof WsError ? wsErrorFa(e.code, e.message) : errText(e)); } busy = false; paint(); } }),
        row({ icon: "logout", t1: "خروج از حساب", t2: "نشست و کانفیگ‌های ساخته‌شده پاک می‌شوند", bad: true, onClick: async () => { await windscribe.logout(); toast("از حساب خارج شدید"); paint(); } })));
      body.push(sec("ضد سانسور"), card(swRow({ icon: "shield", t1: "J - Iran Junk Packets", t2: "قبل از دست‌دادن WireGuard چند بسته‌ی تصادفی می‌فرستد (مثل AmneziaWG). اگر اتصال برقرار نشد خاموشش کنید. Jc=4 · Jmin=40 · Jmax=70", value: !!w.junk, onChange: (v) => setEP("ws", { junk: v }) })));
      const locs = windscribe.locations();
      const lc = card(h("div", { class: "row", onclick: () => { setEP("ws", { loc: null }); paint(); } }, radio(!w.loc), h("span", { class: "ic plain", html: icon("bolt", 22) }), h("div", { class: "tx" }, h("div", { class: "t1" }, "خودکار"), h("div", { class: "t2" }, "اولین مکان سالم"))));
      for (const l of locs) lc.append(h("div", { class: "row", onclick: () => { setEP("ws", { loc: l.id }); paint(); } }, radio(w.loc === l.id), flagImg(l.cc, "flag sm"),
        h("div", { class: "tx" }, h("div", { class: "t1" }, countryName(l.cc) + (l.city ? " - " + l.city : "")), h("div", { class: "t2 ltr", style: { textAlign: "start" } }, l.nick || l.region))));
      body.push(sec(`مکان‌ها (${fa(locs.length)})`), locs.length ? lc : card(h("div", { class: "empty" }, "هنوز مکانی نیست؛ «به‌روزرسانی مکان‌ها» را بزنید.")));
    }
    body.push(sec("روش جایگزین بدون ورود"), card(row({ icon: "folder", t1: "وارد کردن فایل .conf Windscribe", t2: "اگر سرور Windscribe در دسترس نبود، فایل .conf ساخته‌شده در سایت Windscribe را این‌جا وارد کنید (به‌صورت WARP/WireGuard ذخیره می‌شود).", onClick: async () => {
      const f = await pickFile(".conf,.txt"); if (!f) return; const spec = parseWgConf(f.text); if (!spec) return toast("فایل کانفیگ WireGuard نبود");
      save("warp", { ...spec, source: "conf", created: Date.now() }); setEngine("warp"); toast("کانفیگ وارد شد؛ با موتور WARP وصل شوید");
    } })));
    el.append(subPage("Windscribe", "حساب خودتان · رایگان ۱۰ گیگ در ماه", ...body));
  };
  paint();
  return el;
}

// ───────────── Geph ─────────────
export function gephPage() {
  const el = h("div");
  let reg = null; // {progress}
  const paint = async () => {
    el.innerHTML = "";
    const a = geph.get(), g = EP("geph", { exit: null });
    const body = [];
    if (!present.geph) body.push(h("div", { class: "banner" }, h("span", { class: "ic", html: icon("warn", 24) }), h("div", { class: "tx" }, "موتور Geph در این نسخه از برنامه نیست (در نسخه‌های ساخته‌شده در GitHub هست).")));
    if (!a) {
      const code = field({ placeholder: "کد حساب (فقط عدد)", mono: true });
      body.push(sec("حساب Geph"), h("div", { class: "card cardpad" },
        h("div", { class: "t2", style: { marginBottom: "12px" } }, "حساب رایگان بدون ایمیل و رمز ساخته می‌شود و کد آن فقط روی همین کامپیوتر می‌ماند. کد را جایی نگه دارید: هر کس آن را داشته باشد از حساب استفاده می‌کند."),
        reg ? h("div", null, h("div", { class: "t1", style: { fontSize: "1em" } }, `در حال ساخت… ${fa(Math.round(reg.progress * 100))}٪`), progress(reg.progress), h("div", { style: { marginTop: "10px" } }, btn("لغو", () => { reg.cancel = true; }, "ghost sm")))
          : btn("ساخت حساب رایگان", async () => {
            reg = { progress: 0 }; paint();
            try { await geph.register((p) => { reg.progress = p; paint(); }, () => reg?.cancel); toast("حساب رایگان Geph ساخته شد."); reg = null; geph.refresh().then(paint).catch(() => {}); }
            catch (e) { reg = null; toast("ساخت حساب ناموفق بود: " + errText(e).slice(0, 120)); }
            paint();
          }, "block", "add"),
        h("div", { class: "t2", style: { marginTop: "8px" } }, "بدون ایمیل، رمز یا فایل."),
        h("div", { class: "lbl" }, "یا ورود با کد حساب Geph خودتان"), code,
        h("div", { style: { marginTop: "10px" } }, btn("ورود", async () => { const s = normalizeSecret(code.value); if (!s) return toast("کد حساب باید فقط عدد باشد"); geph.setSecret(s); toast("وارد حساب Geph شدید."); paint(); geph.refresh().then(paint).catch(() => {}); }, "soft sm"))));
    } else {
      const i = a.info || {};
      const secretEl = h("span", { class: "ltr mono" }, "•••• •••• ••••");
      body.push(sec("حساب Geph"), card(
        row({ icon: "person", t1: i.plus_expires_unix || i.level === "Plus" ? "حساب Plus" : "حساب رایگان", t2: "کشورهای رایگان، سرعت محدود" + (i.user_id ? " · شناسه " + fa(i.user_id) : "") }),
        row({ icon: "key", t1: "کد حساب", t2: secretEl, onClick: () => { secretEl.textContent = formatSecret(a.secret); } }),
        row({ icon: "copy", t1: "کپی کد حساب", onClick: () => copyText(a.secret, "کد حساب کپی شد") }),
        row({ icon: "del", t1: "حذف حساب از این کامپیوتر", t2: "کد حساب جای دیگر همچنان کار می‌کند", bad: true, onClick: async () => { if (await confirmBox("حذف حساب Geph؟", "کد حساب را قبلاً جایی نگه داشته‌اید؟", "حذف", true)) { geph.logout(); toast("حساب Geph از این کامپیوتر حذف شد"); paint(); } } })));
      const exits = geph.exits().filter((e) => !e.levels.length || e.levels.includes("Free") || e.levels.includes("free"));
      const byCc = new Map(); for (const e of exits) { const k = e.cc; if (!byCc.has(k) || byCc.get(k).load > e.load) byCc.set(k, e); }
      const lc = card(h("div", { class: "row", onclick: () => { setEP("geph", { exit: null }); paint(); } }, radio(!g.exit), h("span", { class: "ic plain", html: icon("bolt", 22) }), h("div", { class: "tx" }, h("div", { class: "t1" }, "خودکار (سریع‌ترین)"))));
      for (const [cc, e] of byCc) lc.append(h("div", { class: "row", onclick: () => { setEP("geph", { exit: { cc } }); paint(); } }, radio(g.exit?.cc === cc), flagImg(cc, "flag sm"), h("div", { class: "tx" }, h("div", { class: "t1" }, countryName(cc)), h("div", { class: "t2" }, (e.city ? e.city + " · " : "") + "بار " + fa(Math.round(e.load * 100)) + "٪"))));
      body.push(sec("کشور خروجی", h("span", { class: "end" }, fa(byCc.size) + " کشور")), byCc.size ? lc : card(h("div", { class: "empty" }, "فهرست کشورها هنوز از Geph نرسیده است.")),
        h("div", { style: { marginTop: "10px" } }, btn("به‌روزرسانی فهرست کشورها", async (ev) => { const b = ev.currentTarget; b.disabled = true; b.textContent = "در حال دریافت…"; try { await geph.refresh(); } catch { toast("دریافت فهرست ناموفق بود"); } paint(); }, "soft sm", "refresh")));
    }
    el.append(subPage("Geph", "رایگان · بدون ایمیل و فایل", ...body));
  };
  paint();
  return el;
}
