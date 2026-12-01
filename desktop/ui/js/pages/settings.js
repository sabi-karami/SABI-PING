// SABI PING Desktop — «تنظیمات», the SettingsScreen of the Android app (ظاهر / اتصال / امنیت / ابزارها).
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, fa, invoke, hasBackend, toast, confirmBox, prompt, copyText, pickFile, openUrl, VERSION } from "../core.js";
import { THEME_LIST } from "../data.js";
import { C, P, setP, onConn } from "../conn.js";
import { look, setLook } from "../look.js";
import { router, onDispose, header, card, sec, note, row, sw, swRow, seg, btn, field } from "../ui.js";

let tab = "look";
const restartHint = () => { if (C.state === "on") toast("برای اعمال تغییر، VPN را قطع و دوباره وصل کنید."); };

export default function settings() {
  const el = h("div", { class: "page" });
  async function paint() {
    const p = P(); el.innerHTML = "";
    el.append(header("تنظیمات"), seg([{ id: "look", label: "ظاهر" }, { id: "conn", label: "اتصال" }, { id: "sec", label: "امنیت" }, { id: "tools", label: "ابزارها" }], tab, (t) => { tab = t; paint(); }, true));
    if (tab === "look") {
      el.append(sec("ظاهر برنامه"), card(
        h("div", { style: { padding: "14px 16px 6px" } }, h("div", { class: "t1" }, "پوسته"), h("div", { class: "t2" }, "روشن، تیره، بر اساس سیستم یا مشکی کامل")),
        h("div", { style: { padding: "6px 12px 14px" } }, seg(THEME_LIST.map((t) => ({ id: t.id, label: t.name })), look().skin, (v) => setLook({ skin: v }), true)),
        row({ icon: "palette", t1: "شخصی‌سازی", t2: "رنگ تأکید، اندازه‌ی متن، گوشه‌ها، دکمه و کارت‌های خانه", onClick: () => router.go("personalize"), cls: "divider" })));
    }
    if (tab === "conn") {
      el.append(sec("حالت اتصال"), card(
        h("div", { style: { padding: "12px" } }, seg([{ id: "tun", label: "تونل (VPN)" }, { id: "proxy", label: "فقط پروکسی" }], p.mode, (v) => { setP({ mode: v }); restartHint(); paint(); }, true)),
        h("div", { class: "note", style: { padding: "0 16px 14px" } }, p.mode === "tun"
          ? "ترافیک کل ویندوز طبق تنظیمات مسیریابی برنامه‌ها از VPN عبور می‌کند. ویندوز یک بار اجازه‌ی مدیر (Administrator) می‌خواهد."
          : "پروکسی سیستم ویندوز روی صابی پینگ تنظیم می‌شود. برنامه‌هایی که پروکسی ویندوز را می‌خوانند (مرورگرها، تلگرام دسکتاپ) از آن عبور می‌کنند. SOCKS5: 127.0.0.1:10808 · HTTP: 127.0.0.1:10809")));
      const lanInfo = h("div", { class: "t2" }, "…");
      el.append(sec("اتصال و شبکه"), card(
        swRow({ icon: "bolt", t1: "اتصال خودکار", t2: "با باز شدن برنامه، اتصال به‌طور خودکار برقرار می‌شود", value: p.autoconnect, onChange: (v) => setP({ autoconnect: v }) }),
        swRow({ icon: "desktop", t1: "اجرا با ویندوز", t2: "صابی پینگ با روشن شدن ویندوز در پس‌زمینه باز می‌شود", value: p.autostart, onChange: async (v, s) => {
          try { await invoke("set_autostart", { on: v }); setP({ autostart: v }); } catch (e) { s.set(!v); toast("تنظیم نشد: " + e); } } }),
        swRow({ icon: "sync", t1: "اتصال دوباره‌ی خودکار", t2: "اگر اتصال قطع شود، صابی پینگ خودش دوباره وصل می‌شود", value: p.reconnect, onChange: (v) => setP({ reconnect: v }) }),
        swRow({ icon: "memory", t1: "حافظه‌ی شبکه", t2: "Auto بهترین موتور هر شبکه را به خاطر می‌سپارد و اول همان را امتحان می‌کند", value: p.memory, onChange: (v) => setP({ memory: v }) })));
      el.append(sec("اشتراک VPN در شبکه‌ی محلی"), card(
        swRow({ icon: "lan", t1: "اشتراک در شبکه‌ی محلی", t2: lanInfo, value: p.lanShare, onChange: (v) => { setP({ lanShare: v }); restartHint(); paint(); } }),
        row({ icon: "tune", t1: "پورت اشتراک", t2: "SOCKS5 و HTTP روی همین پورت (HTTP برای PS5)", end: h("span", { class: "val ltr" }, String(p.lanPort)), onClick: async () => {
          const v = await prompt("پورت اشتراک", "عددی از ۱۰۲۴ تا ۶۵۵۳۵ وارد کنید.", String(p.lanPort), { mono: true });
          if (v == null) return; const n = +v; if (!(n >= 1024 && n <= 65535) || [10808, 10809].includes(n)) return toast("پورت معتبر نیست");
          setP({ lanPort: n }); restartHint(); paint(); } })),
        note("برای دستگاه‌های سازگار، SOCKS5 را انتخاب کنید. کنسول PlayStation 5 از پروکسی HTTP استفاده می‌کند. چون این اتصال رمز ورود ندارد، هر دو دستگاه را به یک شبکه‌ی مطمئن وصل کنید. ممکن است فایروال ویندوز یک بار اجازه بخواهد."));
      invoke("lan_ip").then((ip) => { lanInfo.innerHTML = ""; lanInfo.append(p.lanShare ? (ip ? h("span", { class: "ltr" }, `${ip}:${p.lanPort}`) : "وای‌فای یا شبکه‌ی محلی لازم است") : "خاموش"); }).catch(() => { lanInfo.textContent = p.lanShare ? "روشن" : "خاموش"; });
      el.append(sec("مسیریابی"), card(
        swRow({ icon: "flag", t1: "سایت‌های ایرانی مستقیم", t2: "دامنه‌های .ir و IPهای ایران بدون عبور از تونل", value: p.bypassIran, onChange: (v) => { setP({ bypassIran: v }); restartHint(); } }),
        row({ icon: "link", t1: "دامنه‌های مستقیم من", t2: "سایت‌هایی که اینجا اضافه کنی، بدون فیلترشکن باز می‌شن.", end: h("span", { class: "val" }, p.directDomains.length ? fa(p.directDomains.length) + " سایت" : "خالی"), onClick: () => router.go("domains") }),
        row({ icon: "apps", t1: "برنامه‌های خارج از تونل", t2: p.bypassApps.length ? fa(p.bypassApps.length) + " برنامه مستقیم وصل می‌شوند" : "همه‌ی برنامه‌ها از VPN", onClick: () => router.go("bypass") }),
        swRow({ icon: "block", t1: "مسدود کردن QUIC", t2: "UDP روی پورت 443 مسدود می‌شود تا برنامه‌ها به TCP برگردند؛ به بارگذاری ویدیو کمک می‌کند", value: p.blockQuic, onChange: (v) => { setP({ blockQuic: v }); restartHint(); } })));
      el.append(sec("تنظیمات موتورها"), card(
        row({ icon: "plane", t1: "Xray", t2: "DNS، تونل و روش انتقال", onClick: () => router.go("eng/xray") }),
        row({ icon: "sun", t1: "Cloudflare WARP و Psiphon", t2: "مسیر اتصال، کشور و Endpoint", onClick: () => router.go("eng/pow") }),
        row({ icon: "layers", t1: "Tor", t2: "پل‌ها و گزینه‌های اتصال", onClick: () => router.go("eng/tor") }),
        row({ icon: "bolt", t1: "Direct", t2: "روش عبور از DPI در حالت بدون سرور", onClick: () => router.go("eng/direct") })));
    }
    if (tab === "sec") {
      el.append(sec("امنیت و حریم خصوصی"), card(
        swRow({ icon: "shieldWarn", t1: "کلید قطع اضطراری", t2: "اگر VPN ناخواسته قطع شود، دسترسی برنامه‌ها به اینترنت از راه پروکسی بسته می‌شود تا IP واقعی فاش نشود. با وصل شدن دوباره یا خاموش کردن این گزینه باز می‌شود.", value: p.killSwitch, onChange: (v) => { setP({ killSwitch: v }); if (!v) invoke("block_proxy", { on: false }).catch(() => {}); } }),
        row({ icon: "eye", t1: "تست نشت کامل", t2: "IP، DNS و WebRTC در browserleaks.com", onClick: () => openUrl("https://browserleaks.com/ip") }),
        row({ icon: "radar", t1: "بررسی IP فعلی", t2: C.ip ? h("span", { class: "ltr" }, C.ip + (C.cc ? " · " + C.cc : "")) : "—", onClick: () => router.tab("vpn") })),
        note("صابی پینگ هیچ آماری از شما جمع نمی‌کند. همه‌ی تنظیمات، کانفیگ‌ها و حساب‌ها فقط روی همین کامپیوتر ذخیره می‌شوند."));
    }
    if (tab === "tools") {
      const ver = h("span", { class: "val ltr" }, "…");
      el.append(sec("ابزارها و نگهداری"), card(
        row({ icon: "list", t1: "لاگ زنده", t2: "رویدادهای اتصال برای عیب‌یابی", onClick: () => router.go("logs") }),
        row({ icon: "battery", t1: "باتری و مصرف", t2: "حالت مصرف و صرفه‌جویی جزئی", onClick: () => router.go("battery") }),
        row({ icon: "upload", t1: "پشتیبان‌گیری از تنظیمات", t2: "ذخیره‌ی کانفیگ‌ها، اشتراک‌ها، حساب‌ها و تنظیمات در یک فایل", onClick: backup }),
        row({ icon: "download", t1: "بازیابی از فایل پشتیبان", t2: "فایل sabi-ping-backup.json را انتخاب کنید", onClick: restore }),
        row({ icon: "terminal", t1: "نسخه‌ی موتورها", t2: "Xray، sing-box، Tor، Psiphon و Geph", end: ver }),
        row({ icon: "del", t1: "بازنشانی کامل", t2: "همه‌ی کانفیگ‌ها، حساب‌ها و تنظیمات پاک می‌شوند", bad: true, onClick: reset })),
        h("div", { class: "note", style: { textAlign: "center", marginTop: "10px" } }, "SABI PING ", h("span", { class: "ltr" }, VERSION)));
      invoke("engine_versions").then((v) => { ver.textContent = ""; ver.parentElement.querySelector(".t2").innerHTML = ""; ver.parentElement.querySelector(".t2").append(h("span", { class: "ltr", style: { whiteSpace: "pre-line" } }, String(v || "—"))); }).catch(() => (ver.textContent = "—"));
    }
  }
  paint();
  return el;
}

const KEYS = () => Object.keys(localStorage).filter((k) => k.startsWith("sp2."));
async function backup() {
  const data = { app: "sabi-ping", v: 1, at: new Date().toISOString(), data: Object.fromEntries(KEYS().map((k) => [k, localStorage.getItem(k)])) };
  const ok = await confirmBox("پشتیبان‌گیری", "فایل پشتیبان شامل کانفیگ‌ها، اشتراک‌ها و حساب‌های WARP، Windscribe و Geph است. آن را با کسی به اشتراک نگذارید.", "ذخیره");
  if (!ok) return;
  try { const p = await invoke("save_text", { name: "sabi-ping-backup.json", content: JSON.stringify(data) }); toast("ذخیره شد: " + p, 4000); }
  catch { copyText(JSON.stringify(data), "پشتیبان در کلیپ‌بورد کپی شد"); }
}
async function restore() {
  const f = await pickFile(".json,application/json"); if (!f) return;
  try {
    const j = JSON.parse(f.data); if (j.app !== "sabi-ping" || !j.data) throw 0;
    if (!(await confirmBox("بازیابی", "تنظیمات فعلی با فایل پشتیبان جایگزین می‌شوند.", "بازیابی", true))) return;
    for (const k of KEYS()) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(j.data)) if (k.startsWith("sp2.")) localStorage.setItem(k, v);
    toast("بازیابی شد"); setTimeout(() => location.reload(), 600);
  } catch { toast("این فایل پشتیبان صابی پینگ نیست"); }
}
async function reset() {
  if (!(await confirmBox("بازنشانی کامل", "همه‌ی کانفیگ‌ها، اشتراک‌ها، حساب‌ها و تنظیمات پاک می‌شوند. این کار برگشت‌پذیر نیست.", "پاک کردن همه", true))) return;
  await invoke("stop").catch(() => {}); invoke("block_proxy", { on: false }).catch(() => {});
  for (const k of KEYS()) localStorage.removeItem(k);
  location.reload();
}

/** «دامنه‌های مستقیم من» */
export function domainsPage() {
  const el = h("div", { class: "page" });
  const paint = () => {
    const list = P().directDomains; el.innerHTML = "";
    el.append(header("دامنه‌های مستقیم من"), h("div", { class: "psub", style: { marginTop: "-6px" } }, "سایت‌هایی که اینجا اضافه کنی، بدون فیلترشکن باز می‌شن."));
    const f = field({ placeholder: "مثلاً digikala.com", mono: true });
    const add = () => {
      const d = f.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^\*\./, "");
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return toast("آدرس سایت را مثل digikala.com بنویسید");
      if (!list.includes(d)) setP({ directDomains: [...list, d] }); restartHint(); paint();
    };
    f.addEventListener("keydown", (e) => e.key === "Enter" && add());
    el.append(h("div", { style: { display: "flex", gap: "8px" } }, f, btn("افزودن", add)));
    el.append(sec(list.length ? fa(list.length) + " سایت" : "خالی"));
    if (list.length) el.append(card(...list.map((d) => row({ icon: "globe", t1: h("span", { class: "ltr" }, d), end: h("button", { class: "ibtn", title: "حذف", onclick: () => { setP({ directDomains: list.filter((x) => x !== d) }); restartHint(); paint(); }, html: icon("del", 20) }) }))));
  };
  paint(); return el;
}
