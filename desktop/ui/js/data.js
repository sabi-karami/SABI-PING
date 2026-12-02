// SABI PING Desktop — static data shared with the Android app (texts, engines, palettes, lists).
// Copyright (C) 2026 Saheb Karami — AGPL-3.0-or-later

export const CONTACTS = [
  { k: "گیت‌هاب", url: "https://github.com/sabi-karami", icon: "github" },
  { k: "وب‌سایت", url: "https://www.sahebkarami.com", icon: "globe" },
  { k: "ایمیل", url: "mailto:sahebkarami@gmail.com", icon: "mail" },
  { k: "تلگرام", url: "https://t.me/sahebkarami", icon: "send" },
  { k: "ایکس (X)", url: "https://x.com/sahebkarami", icon: "x" },
  { k: "@sahebkarami", url: "https://t.me/sahebkarami", icon: "phone", ltr: true },
];
export const REPO = "https://github.com/sabi-karami/SABI-PING";
export const SITE = "https://sabi-ping.saheb-karami.workers.dev";
export const TELEGRAM = "https://t.me/sahebkarami";

export const FREE_SOURCES = [
  ["https://raw.githubusercontent.com/mhammaddawudi/freeport/configs/alive.txt",
    "https://cdn.jsdelivr.net/gh/mhammaddawudi/freeport@configs/alive.txt",
    "https://fastly.jsdelivr.net/gh/mhammaddawudi/freeport@configs/alive.txt"],
  ["https://raw.githubusercontent.com/patterniha/Free-Configs/main/configs.txt",
    "https://cdn.jsdelivr.net/gh/patterniha/Free-Configs@main/configs.txt"],
];

/** Engines, in the Android order of the manual list. */
export const ENGINES = [
  { id: "xray", name: "Xray", icon: "plane", sub: "کانفیگ و اشتراک · VLESS، VMess، Trojan، Reality خودتان", settings: "xray" },
  { id: "warp", name: "Cloudflare WARP", icon: "sun", sub: "روی شبکه‌ی کلودفلر WireGuard", settings: "pow" },
  { id: "firefox", name: "Firefox VPN", icon: "paw", sub: "حساب رایگان فایرفاکس · سرورهای موزیلا", settings: "firefox" },
  { id: "psiphon", name: "Psiphon", icon: "cloud", sub: "بدون کانفیگ، مقاوم در فیلترینگ سنگین", settings: "pow" },
  { id: "geph", name: "Geph", icon: "hub", sub: "بدون ایمیل و فایل، حساب رایگان ناشناس داخل برنامه", settings: "geph" },
  { id: "psiwarp", name: "Psiphon + WARP", icon: "layers", sub: "دو لایه: Psiphon از روی WARP", settings: "pow" },
  { id: "tor", name: "Tor + WebTunnel", icon: "layers", sub: "بیشترین ناشناسی، سرعت کمتر", settings: "tor" },
  { id: "windscribe", name: "Windscribe", icon: "wind", sub: "حساب رایگان خودتان، ۱۰ گیگ در ماه · WireGuard", settings: "windscribe" },
  { id: "direct", name: "Direct", icon: "bolt", sub: "بدون سرور؛ فقط عبور از DPI با تکه‌تکه کردن بسته‌ها", settings: "direct" },
];
export const ENGINE = Object.fromEntries(ENGINES.map((e) => [e.id, e]));
export const engineName = (id) => (id === "auto" ? "Auto" : ENGINE[id]?.name || id || "—");
export const AUTO_ORDER = ["xray", "firefox", "windscribe", "tor", "psiwarp", "geph", "psiphon", "warp", "direct"];

/** Themes: system / light / dark / amoled / mono, exactly the Android palettes. */
export const THEMES = {
  light: { bg: "#F4F3EE", surface: "#FFFFFF", surfaceHigh: "#EFEEE8", stroke: "#E6E5DF", text: "#1B2B2A", dim: "#6B7775", faint: "#9AA19F", warn: "#C98A00", bad: "#C0504D", nav: "#FFFFFF", mapSea: "#D3E3E0", mapLand: "#FFFFFF", mapBorder: "#CBD9D6", disc: "#FFFFFF", offGlyph: "#9AA19F", offText: "#9A3B36", dark: false },
  dark: { bg: "#14232B", surface: "#1C2F38", surfaceHigh: "#24414C", stroke: "#28404B", text: "#EEF3F4", dim: "#9AABB2", faint: "#6E828B", warn: "#E0A100", bad: "#E57373", nav: "#182A33", mapSea: "#18303A", mapLand: "#454B4E", mapBorder: "#23353D", disc: "#24414C", offGlyph: "#C3CCCF", offText: "#E57373", dark: true },
  amoled: { bg: "#000000", surface: "#111A1F", surfaceHigh: "#1B262C", stroke: "#22303A", text: "#EEF3F4", dim: "#9AABB2", faint: "#6E828B", warn: "#E0A100", bad: "#E57373", nav: "#0B1013", mapSea: "#0B1418", mapLand: "#2A3338", mapBorder: "#111A1F", disc: "#1B262C", offGlyph: "#C3CCCF", offText: "#E57373", dark: true },
  mono: { bg: "#F5F5F5", surface: "#FFFFFF", surfaceHigh: "#EDEDED", stroke: "#E2E2E2", text: "#111111", dim: "#616161", faint: "#9E9E9E", warn: "#6B6B6B", bad: "#111111", nav: "#FFFFFF", mapSea: "#E6E6E6", mapLand: "#FFFFFF", mapBorder: "#D0D0D0", disc: "#FFFFFF", offGlyph: "#9E9E9E", offText: "#111111", dark: false, mono: true },
};
export const THEME_LIST = [
  { id: "system", name: "سیستم", tile: ["#2A3346", "#1F7A5C", "#E8ECF2", "#E8ECF2"] },
  { id: "light", name: "روشن", tile: ["#EEF2F6", "#1F7A5C", "#C9D3DE", "#C9D3DE"] },
  { id: "dark", name: "تیره", tile: ["#17233A", "#1F7A5C", "#33435C", "#33435C"] },
  { id: "amoled", name: "مشکی", tile: ["#000000", "#1F7A5C", "#2A2A2A", "#2A2A2A"] },
  { id: "mono", name: "سیاه‌وسفید", tile: ["#FFFFFF", "#111111", "#555555", "#555555"] },
];
/** Accent colours (light value, dark value, name). */
export const ACCENTS = [
  { id: "teal", light: "#1F7A5C", dark: "#4CD4A0", name: "فیروزه‌ای" },
  { id: "blue", light: "#3F7FE8", dark: "#7AA7F5", name: "آبی" },
  { id: "violet", light: "#7C5CE6", dark: "#A58CF5", name: "بنفش" },
  { id: "pink", light: "#E0457E", dark: "#F27AA4", name: "صورتی" },
  { id: "orange", light: "#E8772A", dark: "#F59E5C", name: "نارنجی" },
  { id: "amber", light: "#C9971F", dark: "#F2C14E", name: "زرد" },
  { id: "cyan", light: "#1D9CC4", dark: "#4FC8EC", name: "فیروزه‌ای روشن" },
  { id: "lime", light: "#6E9E2E", dark: "#A3CC5A", name: "لیمویی" },
];
export const SWATCH = { teal: "#1F7A5C", blue: "#4F8EF7", violet: "#8E6CF0", pink: "#EF5B8C", orange: "#F98E3A", amber: "#F2C14E", cyan: "#3EC6E8", lime: "#A3CC5A" };

/** Hero ring colours (band, outer, middle, inner) per state, from the Android theme. */
export const HERO = {
  light: { off: ["#EBE9E2", "#E2E0D8", "#D6D4CB", "#C9C7BE"], on: ["#D9E85A", "#C7DC3E", "#B4D132", "#9EC42A"], busy: ["#EEF1DA", "#E5EBC4", "#DAE3AA", "#CDDA8E"], err: ["#F2E8E6", "#EBDCDA", "#E3CDCA", "#D9BDB9"] },
  dark: { off: ["#1B3540", "#22404C", "#2A4C59", "#335866"], on: ["#1C3D33", "#23503F", "#2A6550", "#327B60"], busy: ["#1B3A3E", "#214A49", "#285854", "#2F665F"], err: ["#33262A", "#3E2C30", "#4A3237", "#55383D"] },
};

export const PSIPHON_REGIONS = ["AT", "BE", "BG", "CA", "CH", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GB", "HU", "IE", "IN", "IT", "JP", "LV", "NL", "NO", "PL", "RO", "RS", "SE", "SG", "SK", "US"];

export const WARP_ENDPOINTS = ["162.159.192.1:2408", "162.159.193.10:2408", "162.159.195.1:500", "188.114.97.1:854", "188.114.98.224:1701", "162.159.192.5:4500", "[2606:4700:d0::a29f:c001]:2408"];

export const DIRECT_PRESETS = [
  { id: "auto", name: "خودکار", sub: "هر چهار روش، سریع‌ترین برنده" },
  { id: "record-small", name: "TLS رکورد کوچک", sub: "تکه‌تکه کردن ClientHello در سطح TLS" },
  { id: "record-medium", name: "TLS رکورد متوسط", sub: "تکه‌های بزرگ‌تر، سرعت بیشتر" },
  { id: "tcp-small", name: "TCP کوچک", sub: "تکه‌تکه کردن در سطح TCP با تأخیر" },
  { id: "tcp-medium", name: "TCP متوسط", sub: "تکه‌های بزرگ‌تر در سطح TCP" },
];

/** DNS servers for «DNS بازی» (game / anti-sanction DNS). */
export const GAME_DNS = [
  { name: "Shecan (شکن)", ips: ["178.22.122.100", "185.51.200.2"] },
  { name: "Electro (الکترو)", ips: ["78.157.42.100", "78.157.42.101"] },
  { name: "Begzar (بگذر)", ips: ["185.55.226.26", "185.55.225.25"] },
  { name: "403.online", ips: ["10.202.10.202", "10.202.10.102"] },
  { name: "Radar Game (رادار)", ips: ["10.202.10.10", "10.202.10.11"] },
  { name: "Server.ir", ips: ["194.104.158.48", "194.104.158.78"] },
  { name: "Cloudflare", ips: ["1.1.1.1", "1.0.0.1"] },
  { name: "Google", ips: ["8.8.8.8", "8.8.4.4"] },
  { name: "Quad9", ips: ["9.9.9.9", "149.112.112.112"] },
  { name: "AdGuard", ips: ["94.140.14.14", "94.140.15.15"] },
  { name: "OpenDNS", ips: ["208.67.222.222", "208.67.220.220"] },
];

/** Cloudflare anycast ranges used by the clean IP scanner. */
export const CF_RANGES = ["104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "162.159.0.0/16", "188.114.96.0/20", "190.93.240.0/20", "141.101.64.0/18", "108.162.192.0/18", "198.41.128.0/17", "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "131.0.72.0/22"];

/** SNIs commonly reachable from Iran, for the SNI builder. */
export const SNI_LIST = ["www.speedtest.net", "zula.ir", "www.digikala.com", "chat.deepseek.com", "www.cloudflare.com", "discord.com", "www.visa.com", "cdnjs.cloudflare.com", "www.bing.com", "www.microsoft.com", "www.apple.com", "telewebion.com", "www.aparat.com", "fonts.googleapis.com", "www.samsung.com", "update.microsoft.com", "www.yahoo.com", "github.com", "www.zoom.us", "aws.amazon.com"];

export const SPEED_SERVERS = {
  ookla: "https://www.speedtest.net/api/js/servers?engine=js&https_functional=true&limit=10",
  shatel: "https://speed-interior.shatel.ir/",
};

/** The Geph 5 client config, field by field like GephConfig.kt (geph5-client v0.5.5). */
export function gephConfig(secret, exit) {
  const fronted = (front, host) => ({ fronted: { front, host } });
  return {
    socks5_listen: null, http_proxy_listen: null, pac_listen: null,
    control_listen: null, control_listen_unix: null,
    exit_constraint: !exit || !exit.country ? "auto" : exit.city ? { country_city: [exit.country.toUpperCase(), exit.city] } : { country: exit.country.toUpperCase() },
    allow_direct: true,
    cache: null,
    broker: { priority_race: {
      "1500": { aws_lambda: { function_name: "geph-lambda-bouncer", region: "us-east-1", obfs_key: "855MJGAMB58MCPJBB97NADJ36D64WM2T:C4TN2M1H68VNMRVCCH57GDV2C5VN6V3RB8QMWP235D0P4RT2ACV7GVTRCHX3EC37" } },
      "1000": fronted("https://gcore.com/", "broker-gcore.geph.io"),
      "0": fronted("https://fonts.bunny.net/", "geph-broker-d5ff98b7.b-cdn.net"),
      "500": fronted("https://www.cdn77.com/", "1826209743.rsc.cdn77.org"),
    } },
    tunneled_broker: { direct: "https://broker.geph.io" },
    broker_keys: {
      master: "88c1d2d4197bed815b01a22cadfc6c35aa246dddb553682037a118aebfaa3954",
      mizaru_free: "0558216cbab7a9c46f298f4c26e171add9af87d0694988b8a8fe52ee932aa754",
      mizaru_plus: "cf6f58868c6d9459b3a63bc2bd86165631b3e916bad7f62b578cd9614e0bcb3b",
      mizaru_bw: "3082010a0282010100d0ae53a794ea37bf2e100cb3a872177ec6c11e8375fdcbf92960ce0293465674eb1426a1841b7622a58979a5ff3f8aa2301a621545e9b90bb39d1a6bfda19d6ca1aae74a3192ddfd2b9558eb652c3c2c22f42bdde272852fb67d93cae5846213512c474bf799844aee019bf718f6fa64223be06364459fc8dec66796b141d450d730c4fffe1cac7df8f05591560afa44bcf274f6c0e2303b39c21ab09d19b459ee594512b8341f3d407c026e2509f42c6d89f82f6a3a36fd5c05ad423cd99ad39089403eb9122ea60ef6648afff65438e8e26ce41fa55b9b18741965c77a627bae947bd38fc345e9adab42d6c458f6e194e4232cfd3f04924d5a5e932fe769610203010001",
    },
    port_forward: [],
    spoof_dns: false, passthrough_china: false, allow_lan: true, dry_run: false,
    credentials: { secret: secret || "" },
    sess_metadata: { filter: { nsfw: false, ads: false } },
    task_limit: null,
  };
}

/** «راهنما» — the Android guide, worded for Windows. act = [label, route]. */
export const GUIDE = [
  { key: "start", title: "شروع سریع", intro: "سه قدم تا اتصال امن.", items: [
    { q: "۱. دکمه‌ی اتصال را بزنید", a: "در صفحه‌ی VPN دکمه‌ی بزرگ وسط را بزنید. در حالت «تونل (VPN)» ویندوز یک بار اجازه‌ی مدیر (Administrator) می‌خواهد؛ در حالت «فقط پروکسی» نیازی نیست. وقتی دایره سبز شد و «محافظت شده» نوشته شد، وصل هستید.", act: null },
    { q: "۲. مکان را انتخاب کنید", a: "کارت «مکان» زیر دکمه را بزنید. «مکان هوشمند» سریع‌ترین سرور اندازه‌گیری‌شده را برمی‌دارد. با ستاره، کشورهای دلخواه را در «علاقه‌مندی‌ها» نگه دارید.", act: ["سرورها و کانفیگ‌ها", "servers"] },
    { q: "۳. اگر وصل نشد", a: "موتور را روی Auto بگذارید تا صابی پینگ خودش موتورها را امتحان کند. اگر کانفیگ خودتان را دارید، از «سرورها و کانفیگ‌ها» آن را اضافه کنید.", act: ["تنظیمات Auto", "auto"] },
  ] },
  { key: "engines", title: "موتورها", intro: "هر موتور راه متفاوتی برای عبور از فیلتر است.", items: [
    { q: "کدام موتور را انتخاب کنم؟", a: "اگر مطمئن نیستید Auto را روشن بگذارید. Auto موتورها را به ترتیبی که در تنظیمات Auto چیده‌اید امتحان می‌کند و موتوری که روی هر شبکه وصل شده را برای دفعه‌ی بعد به خاطر می‌سپارد.", act: ["تنظیمات Auto", "auto"] },
    { q: "Xray", a: "با کانفیگ‌ها و لینک اشتراک خودتان کار می‌کند (VLESS، VMess، Trojan، Reality، Shadowsocks). معمولاً سریع‌ترین گزینه است.", act: ["تنظیمات Xray", "eng/xray"] },
    { q: "Cloudflare WARP و Psiphon", a: "بدون نیاز به کانفیگ. WARP تونل WireGuard کلودفلر است و Psiphon شبکه‌ی مقاوم Psiphon. «Psiphon + WARP» دو لایه است: کندتر اما در فیلترینگ سنگین پایدارتر. حساب WARP بار اول خودکار ساخته می‌شود و می‌توانید فایل .conf خودتان را هم وارد کنید.", act: ["تنظیمات WARP و Psiphon", "eng/pow"] },
    { q: "Firefox VPN", a: "همان وی‌پی‌ان رایگان داخل مرورگر فایرفاکس (IP Protection). با ایمیل و رمز حساب فایرفاکس وارد شوید، کد تأییدی که موزیلا ایمیل می‌کند را بزنید و وصل شوید. ترافیک از سرورهای HTTPS موزیلا (Fastly) رد می‌شود؛ HTTP/2 و HTTP/1.1 و روش‌های ضدفیلتر خودکار امتحان می‌شوند. سهمیه‌ی ماهانه را موزیلا تعیین می‌کند.", act: ["Firefox VPN", "eng/firefox"] },
    { q: "Tor + WebTunnel", a: "مسیر چندلایه‌ی Tor از روی پل‌های WebTunnel. بیشترین ناشناسی را دارد ولی کندتر است؛ می‌توانید Snowflake، obfs4 یا پل‌های خودتان را هم بگذارید و پل تازه از Tor بگیرید.", act: ["تنظیمات Tor", "eng/tor"] },
    { q: "Windscribe", a: "با حساب رایگان Windscribe خودتان (۱۰ گیگ در ماه) با نام کاربری و رمز داخل برنامه وارد شوید؛ مکان‌های رایگان خودکار اضافه می‌شوند. ضد سانسور ایران (Junk Packets) اختیاری است و پیش‌فرض خاموش.", act: ["Windscribe", "eng/windscribe"] },
    { q: "Geph", a: "بدون ایمیل، رمز یا فایل: بار اول برنامه خودش یک حساب رایگان و ناشناس Geph می‌سازد (حدود یک دقیقه) و کد حساب را روی همین کامپیوتر نگه می‌دارد. اگر حساب Geph دارید، می‌توانید با کد حساب وارد شوید. حساب رایگان فقط کشورهای رایگان را دارد و سرعتش محدود است.", act: ["Geph", "eng/geph"] },
    { q: "Direct", a: "بدون سرور: فقط بسته‌ها طوری فرستاده می‌شوند که فیلتر (DPI) آن‌ها را نشناسد. IP شما عوض نمی‌شود.", act: ["تنظیمات Direct", "eng/direct"] },
  ] },
  { key: "configs", title: "کانفیگ و اشتراک", intro: "افزودن، به‌روزرسانی و اشتراک‌گذاری.", items: [
    { q: "افزودن کانفیگ", a: "در «سرورها و کانفیگ‌ها» دکمه‌ی + را بزنید و یکی را انتخاب کنید: از کلیپ‌بورد، از فایل، از تصویر QR، اسکن QR روی صفحه‌ی نمایش، یا چسباندن لینک اشتراک.", act: ["سرورها و کانفیگ‌ها", "servers"] },
    { q: "لینک اشتراک (Subscription)", a: "لینکی که با http یا https شروع می‌شود و چند کانفیگ را با هم می‌آورد. صابی پینگ آن را ذخیره می‌کند و با «به‌روزرسانی» کانفیگ‌های تازه را می‌گیرد. اگر سرور حجم و تاریخ انقضا را بفرستد، کنار اشتراک نشان داده می‌شود.", act: null },
    { q: "اشتراک‌گذاری با دیگران", a: "هر کانفیگ یا لینک اشتراک را می‌شود کپی کرد، به‌صورت QR نشان داد یا در یک فایل ذخیره کرد.", act: ["اشتراک‌گذاری", "share"] },
  ] },
  { key: "trouble", title: "حل مشکل", intro: "رایج‌ترین مشکل‌ها و راه حل‌شان.", items: [
    { q: "وصل نمی‌شود", a: "۱) Auto را روشن کنید. ۲) اگر کانفیگ دارید، در «سرورها» پینگ همه را بگیرید و سریع‌ترین را انتخاب کنید. ۳) شبکه را عوض کنید (وای‌فای ↔ هات‌اسپات گوشی). ۴) اگر آنتی‌ویروس فایل‌های موتور را پاک کرده، پوشه‌ی برنامه را مستثنا کنید. ۵) اگر باز هم نشد، از «گزارش مشکل» فایل لاگ را بفرستید.", act: ["گزارش مشکل", "report"] },
    { q: "بعد از خواب یا عوض شدن شبکه قطع می‌شود", a: "در تنظیمات، «اتصال مجدد خودکار» را روشن بگذارید. برای اینکه با روشن شدن ویندوز هم وصل شوید، «اجرا با ویندوز» و «اتصال خودکار» را روشن کنید.", act: ["باتری و مصرف", "battery"] },
    { q: "یک برنامه با وی‌پی‌ان کار نمی‌کند", a: "برنامه‌های بانکی یا ایرانی را خارج از تونل بگذارید تا مستقیم وصل شوند (در حالت تونل). در حالت «فقط پروکسی» برنامه‌هایی که پروکسی ویندوز را نمی‌خوانند از تونل رد نمی‌شوند؛ حالت تونل را امتحان کنید.", act: ["برنامه‌های خارج از تونل", "bypass"] },
    { q: "سایت‌های ایرانی باز نمی‌شوند یا کندند", a: "در تنظیمات، «سایت‌های ایرانی مستقیم» را روشن کنید تا دامنه‌های ‎.ir‎ و IPهای ایران بدون تونل باز شوند.", act: ["تنظیمات", "settings"] },
    { q: "سرعت کم است", a: "در «تست سرعت» سرعت را با و بدون وی‌پی‌ان مقایسه کنید. موتورهای دولایه (Tor و Psiphon + WARP) کندترند؛ برای سرعت Xray یا WireGuard را امتحان کنید.", act: ["تست سرعت", "tab/speed"] },
  ] },
  { key: "privacy", title: "حریم خصوصی", intro: "صابی پینگ چه چیزی را اندازه می‌گیرد.", items: [
    { q: "پینگ‌ها واقعی‌اند؟", a: "بله. هیچ عددی تخمینی نیست: کانفیگ‌ها با تست واقعی تأخیر از داخل Xray، سرورهای Windscribe با اتصال TCP، و اتصال فعلی با درخواست واقعی از داخل تونل اندازه‌گیری می‌شوند.", act: null },
    { q: "کشور و IP روی نقشه از کجا می‌آید؟", a: "بعد از اتصال، IP خروجی از داخل تونل با DB-IP و Cloudflare بررسی می‌شود. اگر کشور خروجی واقعی با کشور انتخابی فرق داشته باشد، کشور واقعی نشان داده می‌شود.", act: null },
    { q: "چه داده‌ای فرستاده می‌شود؟", a: "صابی پینگ هیچ آماری از شما جمع نمی‌کند. فایل لاگ فقط وقتی خودتان آن را ذخیره یا ارسال کنید از کامپیوتر خارج می‌شود.", act: null },
  ] },
];

export const ERRORS = {
  NEED_ADMIN: "حالت تونل به اجازه‌ی مدیر (Administrator) نیاز دارد",
  NO_SERVERS: "هیچ کانفیگ سالمی پیدا نشد",
  NO_WG: "تنظیمات WireGuard کامل نیست",
  NO_GEPH: "حساب Geph ساخته نشده",
  NO_BRIDGES: "پل Tor پیدا نشد",
  XRAY_FAILED: "Xray اجرا نشد",
  TUN_FAILED: "تونل ساخته نشد (sing-box)",
  PROBE_FAILED: "موتور بالا آمد اما اینترنت از داخلش جواب نداد",
  TIMEOUT: "زمان اتصال تمام شد",
  ENGINE_EXITED: "موتور بسته شد",
  NO_ENGINE: "این موتور در این نسخه نصب نیست",
  ANDROID_ONLY: "این موتور فعلاً فقط در اندروید است",
  FX_REACH: "به سرور موزیلا نرسیدیم؛ با یک موتور دیگر وصل شوید و دوباره امتحان کنید",
  FX_BLOCKED: "سد ضدربات موزیلا درخواست را رد کرد (۴۰۶)؛ شبکه را عوض کنید یا با موتور دیگری وارد شوید",
  FX_QUOTA: "سهمیه‌ی Firefox VPN این ماه تمام شده یا موزیلا موقتاً محدود کرده",
  FX_PASS: "مجوز اتصال Firefox VPN گرفته نشد",
  FX_LIST: "فهرست سرورهای موزیلا گرفته نشد",
  FX_API: "خطای حساب فایرفاکس",
  FX_CODE: "کد تأیید باید ۶ رقم باشد",
  FX_RATE: "موزیلا موقتاً درخواست‌ها را محدود کرده؛ چند دقیقه بعد دوباره امتحان کنید",
  FX_NO_SESSION: "نشست ورود پیدا نشد؛ دوباره وارد شوید",
  FX_UNVERIFIED: "ورود هنوز تأیید نشده؛ کد ایمیل را وارد کنید",
  NEEDS_LOGIN: "اول وارد حساب شوید",
  NO_BACKEND: "برنامه باید داخل ویندوز اجرا شود",
};
export function errText(e) {
  const s = String(e?.message || e || "");
  const code = s.split(":")[0];
  return ERRORS[code] || s.slice(0, 160);
}
