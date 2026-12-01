// SABI PING Desktop — «پروفایل», exactly ProfileTab.kt (+ CreatorContactsGroup). © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, openUrl, VERSION } from "../core.js";
import { TELEGRAM } from "../data.js";
import { P, setP } from "../conn.js";
import { applyLook } from "../look.js";
import { router, card, sec, row, seg, made } from "../ui.js";

export const POWER = [
  { id: "balanced", label: "متعادل", sub: "همه‌ی قابلیت‌ها و انیمیشن‌ها" },
  { id: "low", label: "کم‌مصرف", sub: "بدون پینگ پس‌زمینه، بررسی تونل هر ۳ دقیقه، انیمیشن کم، نقشه ثابت" },
  { id: "ultra", label: "فوق‌کم‌مصرف", sub: "بدون انیمیشن و بررسی دوره‌ای؛ فقط هنگام تغییر شبکه" },
];
export function setPower(id) { setP({ battery: id }); applyLook(); }

export const identity = () => h("div", { class: "row static", style: { minHeight: "auto", padding: "14px" } },
  h("img", { src: "assets/logo.png", alt: "", style: { width: "48px", height: "48px", borderRadius: "12px" } }),
  h("span", { class: "tx" }, h("div", { class: "t1", style: { fontSize: "1.28em" } }, "صابی پینگ"),
    h("div", { class: "t2" }, h("span", { class: "ltr" }, "SABI PING"), " · نسخه‌ی ", h("span", { class: "ltr" }, VERSION)),
    h("div", { style: { marginTop: "3px" } }, made())));

export function creatorGroup() {
  return [sec("سازنده"), card(
    h("div", { style: { display: "flex", justifyContent: "center", padding: "16px 0", color: "var(--text)", fontSize: "1.05em" } }, made()),
    row({ icon: "code", t1: "گیت‌هاب", t2: h("span", { class: "ltr" }, "github.com/sabi-karami"), onClick: () => openUrl("https://github.com/sabi-karami") }),
    row({ icon: "globe", t1: "وب‌سایت", t2: h("span", { class: "ltr" }, "sahebkarami.com"), onClick: () => openUrl("https://www.sahebkarami.com") }),
    row({ icon: "mail", t1: "ایمیل", t2: h("span", { class: "ltr" }, "sahebkarami@gmail.com"), onClick: () => openUrl("mailto:sahebkarami@gmail.com") }),
    row({ icon: "send", t1: "تلگرام", t2: h("span", { class: "ltr" }, "@sahebkarami"), onClick: () => openUrl(TELEGRAM) }),
    row({ icon: "x", t1: "ایکس (توییتر)", t2: h("span", { class: "ltr" }, "@sahebkarami"), onClick: () => openUrl("https://x.com/sahebkarami") }),
    row({ icon: "phone", t1: "تماس تلفنی", t2: h("span", { class: "ltr" }, "@sahebkarami"), onClick: () => openUrl("https://t.me/sahebkarami") }))];
}

export default function profile() {
  const el = h("div", { class: "page" });
  el.append(h("div", { class: "ptitle" }, "پروفایل"), card(identity()));
  const subEl = h("div", { class: "dim", style: { fontSize: ".86em", marginTop: "8px", lineHeight: 1.7 } });
  const cur = () => POWER.find((x) => x.id === P().battery) || POWER[0];
  subEl.textContent = cur().sub;
  el.append(sec("حالت باتری"), card(
    h("div", { style: { padding: "12px" } }, seg(POWER.map((x) => ({ id: x.id, label: x.label })), cur().id, (id) => { setPower(id); subEl.textContent = cur().sub; }, true), subEl),
    row({ icon: "battery", t1: "باتری و مصرف", t2: "حالت مصرف و صرفه‌جویی جزئی در ویندوز", onClick: () => router.go("battery"), cls: "divider" })));
  el.append(sec("اتصال"), card(
    row({ icon: "globe", t1: "سرورها و کانفیگ‌ها", t2: "افزودن کانفیگ و اشتراک، کانفیگ رایگان، پینگ", onClick: () => router.go("servers") }),
    row({ icon: "sparkle", t1: "موتورها", t2: "Auto، ترتیب امتحان و تنظیمات هر موتور", onClick: () => router.tab("engines") }),
    row({ icon: "apps", t1: "برنامه‌های خارج از تونل", t2: "برنامه‌هایی که از وی‌پی‌ان عبور نکنند", onClick: () => router.go("bypass") }),
    row({ icon: "share", t1: "اشتراک‌گذاری کانفیگ‌ها", t2: "کپی، QR یا ارسال لینک کانفیگ و اشتراک", onClick: () => router.go("share") })));
  el.append(sec("برنامه"), card(
    row({ icon: "gear", t1: "تنظیمات", t2: "ظاهر، اتصال، امنیت و ابزارها", onClick: () => router.go("settings") }),
    row({ icon: "palette", t1: "شخصی‌سازی", t2: "پوسته، رنگ، دکمه و کارت‌های خانه", onClick: () => router.go("personalize") })));
  el.append(sec("ابزارها"), card(
    row({ icon: "route", t1: "تست مسیر Xray", t2: "بهترین مسیر برای کانفیگ انتخاب‌شده", onClick: () => router.go("routetest") }),
    row({ icon: "build", t1: "سازنده SNI", t2: "ساخت و آزمایش کانفیگ با SNI", onClick: () => router.go("sni") }),
    row({ icon: "list", t1: "لاگ زنده", t2: "رویدادهای اتصال برای عیب‌یابی", onClick: () => router.go("logs") }),
    row({ icon: "shield", t1: "تست نشت کامل", t2: "IP، DNS و WebRTC در browserleaks.com", onClick: () => openUrl("https://browserleaks.com/ip") })));
  el.append(...creatorGroup());
  el.append(sec("پشتیبانی"), card(
    row({ icon: "send", t1: "تلگرام صاحب کرمی", t2: h("span", { class: "ltr" }, "@sahebkarami"), onClick: () => openUrl(TELEGRAM) }),
    row({ icon: "support", t1: "پشتیبانی و به‌روزرسانی", t2: "نسخه‌ی جدید، کد منبع و مجوزها", onClick: () => router.go("support") }),
    row({ icon: "bug", t1: "گزارش مشکل", t2: "فایل لاگ، گزارش خطا و مشخصات دستگاه", onClick: () => router.go("report") })));
  return el;
}
