<div align="center">

<img src="docs/images/logo.png" width="200" alt="SABI PING logo">

# SABI PING · صابی پینگ

**عبور هوشمند از فیلتر، فقط با یک لمس**<br>
<sub>Smart multi-engine VPN for Android &amp; Windows</sub>

<p>
<a href="https://github.com/sabi-karami/SABI-PING/releases/latest"><img src="https://img.shields.io/github/v/release/sabi-karami/SABI-PING?style=for-the-badge&color=00A676&label=release" alt="release"></a>
<a href="https://github.com/sabi-karami/SABI-PING/releases"><img src="https://img.shields.io/github/downloads/sabi-karami/SABI-PING/total?style=for-the-badge&color=008A61" alt="downloads"></a>
<img src="https://img.shields.io/badge/Android-7.0%2B-34D399?style=for-the-badge&logo=android&logoColor=white" alt="android">
<img src="https://img.shields.io/badge/Windows-10%20%7C%2011-22D3EE?style=for-the-badge&logo=windows&logoColor=white" alt="windows">
<a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-5EEAFF?style=for-the-badge" alt="license"></a>
<a href="https://t.me/sahebkarami"><img src="https://img.shields.io/badge/Telegram-Saheb%20Karami-2AABEE?style=for-the-badge&logo=telegram&logoColor=white" alt="telegram"></a>
</p>

<img src="docs/images/banner.png" width="100%" alt="SABI PING">

<b><a href="#fa">فارسی</a> · <a href="#en">English</a></b>

</div>

---

<div dir="rtl" id="fa">

## ✨ صابی پینگ چیست؟

**صابی پینگ** یک برنامهٔ VPN برای اندروید و ویندوز است، کاملاً فارسی و راست‌به‌چپ، که **۱۰ موتور اتصال** را در یک برنامه جمع کرده است. کافی است دکمهٔ اتصال را بزنید؛ صابی پینگ خودش موتورها را یکی‌یکی امتحان می‌کند، راهی را که روی شبکهٔ شما جواب داده پیدا می‌کند و برای دفعهٔ بعد به خاطر می‌سپارد.

## 🚀 موتورها

<img src="docs/images/engines.png" width="100%" alt="موتورهای صابی پینگ">

| موتور | توضیح |
|---|---|
| 🤖 **Auto** | همهٔ موتورها را به ترتیب امتحان می‌کند و بهترین را برای هر شبکه به خاطر می‌سپارد |
| ⚡ **Xray** | کانفیگ و اشتراک شخصی: VLESS، VMess، Trojan، Shadowsocks، Reality، WS، gRPC |
| 🦊 **Firefox VPN** | با حساب رایگان فایرفاکس، همراه با فرگمنت TLS، آی‌پی تمیز و HTTP/1.1، HTTP/2، HTTP/3 |
| ☁️ **Cloudflare WARP** | وارپ معمولی و «وارپ داخل وارپ» (دو تونل تو در تو) |
| 🛡️ **Psiphon** | سایفون و سایفون + وارپ، پایدار در سخت‌ترین شبکه‌ها |
| 🌍 **Geph** | رایگان و ناشناس، بدون ایمیل و رمز، با انتخاب کشور خروجی |
| 🧅 **Tor + پل‌ها** | شبکهٔ تور با پل‌های WebTunnel، **obfs4**، **Snowflake** و meek در اندروید و ویندوز؛ پل‌های داخلی Tor با یک لمس، پل دستی، پل تازه از Moat و ربات تلگرام @GetBridgesBot، و انتخاب کشور خروجی |
| 🔐 **WireGuard** | کانفیگ شخصی، Proton VPN یا Windscribe |
| 🎮 **Game DNS** | فقط DNS از تونل عبور می‌کند؛ کمترین پینگ برای بازی |
| 🛣️ **Direct** | مسیر مستقیم با روش‌های ضدفیلتر |

## 💎 امکانات

<img src="docs/images/features.png" width="100%" alt="امکانات صابی پینگ">

- 📦 اشتراک خصوصی با نمایش حجم مصرفی، حجم کل و تاریخ انقضا، به‌روزرسانی یکجا و حذف گروهی
- 🗺️ انتخاب مکان با پرچم، پینگ، علاقه‌مندی‌ها و مکان‌های اخیر، روی نقشهٔ جهان
- ✂️ تونل جداگانه: برنامه‌های دلخواه بیرون از VPN
- 📶 تست سرعت (Ookla و شاتل)، تست مسیر، سازندهٔ SNI و لاگ زنده
- 🔋 سه حالت مصرف باتری، ویجت صفحهٔ اصلی و کاشی اتصال سریع
- 🔄 به‌روزرسانی داخل برنامه، مستقیم از همین مخزن؛ بعد از دانلود، نصب‌کنندهٔ اندروید خودش باز می‌شود

## 📥 دانلود و نصب

آخرین نسخه را از **[صفحهٔ Releases](https://github.com/sabi-karami/SABI-PING/releases/latest)** دانلود کنید:

| گوشی شما | فایل |
|---|---|
| بیشتر گوشی‌های امروزی (۶۴ بیتی) | `SABI-PING-<نسخه>-arm64-v8a.apk` |
| گوشی‌های قدیمی (۳۲ بیتی) | `SABI-PING-<نسخه>-armeabi-v7a.apk` |
| مطمئن نیستید؟ | `SABI-PING-<نسخه>-universal.apk` (روی همه نصب می‌شود) |

نیازمند اندروید ۷ یا بالاتر. اگر مطمئن نیستید، اول نسخهٔ `arm64-v8a` را امتحان کنید.

### 🪟 نسخهٔ ویندوز (SABI PING Desktop)

| نوع | فایل |
|---|---|
| نصب‌کننده (پیشنهادی) | `SABI-PING-<نسخه>-windows-x64-setup.exe` |
| نسخهٔ قابل حمل (بدون نصب) | `SABI-PING-<نسخه>-windows-x64-portable.zip` |

- موتورها: **Xray** (VLESS / VMess / Trojan / Shadowsocks با Reality، XHTTP، WS و gRPC)، **🦊 Firefox VPN** (حساب رایگان فایرفاکس، HTTP/2 و HTTP/1.1، ضدفیلتر)، **Cloudflare WARP**، **Psiphon**، **Psiphon + WARP**، **Tor**، **Windscribe**، **Geph** و **Direct**
- حالت خودکار: همهٔ موتورها را به ترتیب امتحان می‌کند و از بین سرورها، کم‌پینگ‌ترین را خودکار انتخاب می‌کند
- دو حالت اتصال: **پروکسی سیستم** (بدون نیاز به دسترسی مدیر) و **VPN کامل (TUN)** برای تمام برنامه‌ها
- دریافت سرورهای رایگان، Paste از کلیپ‌بورد، لینک اشتراک و تست پینگ همزمان
- عبور مستقیم سایت‌های ایرانی، رابط فارسی و انگلیسی
- نیازمند ویندوز ۱۰ یا ۱۱ (۶۴ بیتی)

> 🔒 فقط از صفحهٔ رسمی Releases همین مخزن دانلود کنید. همهٔ نسخه‌ها با کلید امضای اختصاصی صابی پینگ امضا شده‌اند و نسخه‌های دستکاری‌شده اجرا نمی‌شوند.

## 🔏 حریم خصوصی

صابی پینگ هیچ حساب کاربری، سرور مرکزی یا آمارگیری ندارد. برنامه فقط به سرویس‌هایی وصل می‌شود که خودتان انتخاب می‌کنید. گزارش مشکل فقط وقتی خودتان بخواهید و از راهی که خودتان انتخاب می‌کنید فرستاده می‌شود.

## 🛠️ ساخت از سورس

ساخت با GitHub Actions انجام می‌شود (`.github/workflows/build.yml`). موتورهای sing-box و Geph در همان CI از سورس رسمی ساخته می‌شوند.

## 👨‍💻 سازنده

<div align="center">

<img src="docs/images/creator.png" width="100%" alt="ساخته شده با عشق توسط صاحب کرمی">

**ساخته شده با <img src="docs/images/heart.svg" width="22" align="center" alt="❤"> توسط [صاحب کرمی](https://github.com/sabi-karami)**

</div>

| | |
|---|---|
| 🐙 گیت‌هاب | [github.com/sabi-karami](https://github.com/sabi-karami) |
| ✉️ ایمیل | [sahebkarami@gmail.com](mailto:sahebkarami@gmail.com) |
| ✈️ تلگرام | [@sahebkarami](https://t.me/sahebkarami) |
| 💬 واتس‌اپ | `sahebkarami` |
| 𝕏 ایکس | [@sahebkarami](https://x.com/sahebkarami) |

## 📜 مجوز

صابی پینگ نرم‌افزار آزاد است و تحت مجوز **GNU AGPL-3.0** منتشر می‌شود. این برنامه نسخهٔ تغییریافته‌ای از پروژهٔ متن‌باز Blackdey است؛ جزئیات در `NOTICE.md` و `THIRD_PARTY_NOTICES.md` آمده است. نام، آرم و تصاویر «صابی پینگ» جزو مجوز کد نیستند.

</div>

---

<div id="en">

## ✨ What is SABI PING?

**SABI PING** is a Persian-first VPN client for Android and Windows that bundles **10 connection engines** in one app. Tap connect and SABI PING tries each engine in turn, finds the route that works on your network, and remembers it for next time.

## 🚀 Engines

| Engine | What it does |
|---|---|
| 🤖 **Auto** | Tries every engine in order and remembers the winner per network |
| ⚡ **Xray** | Your own configs and subscriptions: VLESS, VMess, Trojan, Shadowsocks, Reality, WS, gRPC |
| 🦊 **Firefox VPN** | Free Firefox account, with TLS fragmenting, clean IPs and HTTP/1.1, HTTP/2, HTTP/3 |
| ☁️ **Cloudflare WARP** | WARP and WARP-in-WARP (a second tunnel inside the first) |
| 🛡️ **Psiphon** | Psiphon and Psiphon + WARP, steady on the toughest networks |
| 🌍 **Geph** | Free and anonymous, no e-mail or password, exit-country picker |
| 🧅 **Tor + bridges** | Tor with WebTunnel, **obfs4**, **Snowflake** and meek bridges on Android and Windows; one-tap built-in bridges, pasted bridges, fresh bridges from Moat or @GetBridgesBot, and exit-country selection |
| 🔐 **WireGuard** | Your own config, Proton VPN or Windscribe |
| 🎮 **Game DNS** | Only DNS goes through the tunnel, for the lowest game ping |
| 🛣️ **Direct** | A direct route with anti-filter techniques |

## 💎 Features

- 📦 Private subscriptions with used/total data and expiry, refresh-all and bulk delete
- 🗺️ Location picker with flags, ping, favourites and recents on a world map
- ✂️ Split tunnelling: keep chosen apps outside the VPN
- 📶 Speed test (Ookla, Shatel), route test, SNI builder and live log
- 🔋 Three battery modes, a home-screen widget and a quick-settings tile
- 🔄 In-app updates straight from this repository; Android's installer opens by itself once the download finishes

## 📥 Download

Get the latest build from **[Releases](https://github.com/sabi-karami/SABI-PING/releases/latest)**: `arm64-v8a` for most phones, `armeabi-v7a` for older 32-bit phones, or `universal` if unsure. Android 7.0+.

### 🪟 Windows (SABI PING Desktop)

Download `SABI-PING-<version>-windows-x64-setup.exe` (installer) or the `portable.zip` from **[Releases](https://github.com/sabi-karami/SABI-PING/releases/latest)**. Windows 10/11 x64.

- Engines: **Xray** (VLESS / VMess / Trojan / Shadowsocks incl. Reality, XHTTP, WS, gRPC), **🦊 Firefox VPN** (free Firefox account, HTTP/2 + HTTP/1.1, anti-filter), **Cloudflare WARP**, **Psiphon**, **Psiphon + WARP**, **Tor**, **Windscribe**, **Geph** and **Direct**
- Auto mode tries each engine in turn and load-balances across the lowest-ping servers
- **System proxy** mode (no admin needed) or **Full VPN (TUN)** for every app
- Free server lists, clipboard import, subscriptions, parallel ping tests, Iran bypass, Persian & English UI

The desktop source lives in [`desktop/`](desktop) (Tauri + Rust).

## 🔏 Privacy

No accounts, no central server, no analytics. The app only talks to the services you choose. Problem reports are sent only when you decide, through the app you pick.

## 👨‍💻 Maker

**Made with <img src="docs/images/heart.svg" width="20" align="center" alt="❤"> by [Saheb Karami](https://github.com/sabi-karami)** · [sahebkarami@gmail.com](mailto:sahebkarami@gmail.com) · [Telegram](https://t.me/sahebkarami) · [X](https://x.com/sahebkarami)

## 📜 License

Free software under **GNU AGPL-3.0**. SABI PING is a modified version of the open-source Blackdey project; see `NOTICE.md` and `THIRD_PARTY_NOTICES.md`. The SABI PING name, logo and artwork are not covered by the code licence.

</div>

<div align="center">
<br>
<img src="docs/images/logo.png" width="64" alt="SABI PING"><br>
<sub>© 2026 Saheb Karami · SABI PING</sub>
</div>
