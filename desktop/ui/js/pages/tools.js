// SABI PING Desktop — sub-pages of «پروفایل»: bypass apps, share, live log, support/update, report, battery, licenses.
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, fa, invoke, hasBackend, toast, confirmBox, copyText, openUrl, esc, VERSION, http, fetchText } from "../core.js";
import { REPO, SITE, TELEGRAM, TELEGRAM_ID, engineName } from "../data.js";
import { C, P, setP, onConn } from "../conn.js";
import { servers, subs } from "../servers.js";
import { look, setLook } from "../look.js";
import { showQr } from "./servers.js";
import { POWER, setPower, creatorGroup } from "./profile.js";
import { router, onDispose, header, card, sec, note, row, sw, swRow, seg, chips, btn, field, spinner, made } from "../ui.js";

const sub = (t) => h("div", { class: "psub", style: { marginTop: "-6px" } }, t);
const restartHint = () => { if (C.state === "on") toast("برای اعمال تغییر، VPN را قطع و دوباره وصل کنید."); };

// ───── برنامه‌های خارج از تونل (SplitTunnelPage) ─────
export function bypassPage() {
  const el = h("div", { class: "page" });
  let procs = null, q = "";
  const paint = () => {
    const p = P(), sel = p.bypassApps, mode = sel.length ? "bypass" : load2();
    el.innerHTML = "";
    el.append(header("برنامه‌های خارج از تونل"), sub("کدام برنامه‌ها از VPN بگذرند و کدام مستقیم"));
    el.append(sec("حالت"), seg([{ id: "all", label: "همه از VPN" }, { id: "bypass", label: "انتخابی بیرون از تونل" }], mode, (m) => { sessionStorage.setItem("bp.mode", m); if (m === "all") { setP({ bypassApps: [] }); restartHint(); } paint(); }, true));
    if (mode === "all") { el.append(note("همه‌ی برنامه‌های ویندوز از تونل عبور می‌کنند (پیشنهادی). برای انتخاب برنامه‌ها، حالت دیگر را بزنید.")); return; }
    el.append(note(p.mode === "proxy" ? "در حالت «فقط پروکسی» این فهرست اثری ندارد؛ برای استفاده از آن، حالت اتصال را روی «تونل (VPN)» بگذارید." : "مثلاً برنامه‌های بانکی و ایرانی مستقیم وصل شوند و بقیه از VPN. تیک‌خورده‌ها مستقیم وصل می‌شوند."));
    const s = h("div", { class: "search", style: { marginTop: "10px" } }, h("span", { style: { display: "contents" }, html: icon("search", 22) }), h("input", { placeholder: "جست‌وجوی برنامه (نام فایل exe)", value: q, oninput: (e) => { q = e.target.value; list(); } }));
    const box = h("div");
    const addBtn = btn("افزودن دستی", async () => {
      const v = (await (await import("../core.js")).prompt("افزودن برنامه", "نام فایل اجرایی، مثلاً chrome.exe", "", { mono: true })) || "";
      const n = v.trim().split(/[\\/]/).pop(); if (!n) return; if (!/\.exe$/i.test(n)) return toast("نام باید با .exe تمام شود");
      if (!P().bypassApps.some((x) => x.toLowerCase() === n.toLowerCase())) setP({ bypassApps: [...P().bypassApps, n] }); restartHint(); paint();
    }, "soft sm", "add");
    el.append(s, h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", margin: "16px 6px 10px" } }, h("b", { class: "dim" }, `${fa(sel.length)} انتخاب`), addBtn), box);
    function list() {
      box.innerHTML = "";
      const chosen = P().bypassApps;
      if (procs == null) { box.append(h("div", { class: "card empty", style: { display: "flex", gap: "10px", alignItems: "center" } }, spinner(), "در حال خواندن برنامه‌های در حال اجرا…")); return; }
      const all = [...new Set([...chosen, ...procs].map((x) => x))].filter((n, i, a) => a.findIndex((y) => y.toLowerCase() === n.toLowerCase()) === i);
      const f = all.filter((n) => !q || n.toLowerCase().includes(q.toLowerCase()));
      const on = f.filter((n) => chosen.some((c) => c.toLowerCase() === n.toLowerCase())), off = f.filter((n) => !on.includes(n));
      const item = (n, checked) => row({ icon: "apps", t1: h("span", { class: "ltr" }, n), end: sw(checked, (v) => { const cur = P().bypassApps.filter((x) => x.toLowerCase() !== n.toLowerCase()); setP({ bypassApps: v ? [...cur, n] : cur }); restartHint(); el.querySelector(".dim").textContent = `${fa(P().bypassApps.length)} انتخاب`; }) });
      if (!f.length) { box.append(h("div", { class: "card empty" }, "برنامه‌ای پیدا نشد.")); return; }
      if (on.length) box.append(h("div", { class: "sec" }, "انتخاب‌شده"), card(...on.map((n) => item(n, true))));
      if (off.length) box.append(h("div", { class: "sec" }, "انتخاب نشده · در حال اجرا"), card(...off.slice(0, 300).map((n) => item(n, false))));
    }
    list();
    if (procs == null) invoke("list_processes").then((l) => { procs = (l || []).filter((n) => !/^(svchost|system|csrss|wininit|winlogon|lsass|smss|services|dwm|fontdrvhost|conhost|registry|sabi-ping|xray|sing-box|tor|psiphon.*|geph5-client|lyrebird|snowflake-client)\.exe$/i.test(n)); list(); }).catch(() => { procs = []; list(); });
  };
  const load2 = () => sessionStorage.getItem("bp.mode") || "all";
  paint(); return el;
}

// ───── اشتراک‌گذاری (SharePage) ─────
export function sharePage() {
  const el = h("div", { class: "page" });
  el.append(header("اشتراک‌گذاری"), sub("کانفیگ یا لینک اشتراک را برای دوستانتان بفرستید"),
    h("div", { class: "banner" }, h("span", { class: "ic", html: icon("warn", 24) }), h("div", { class: "tx" }, "فقط با کسانی که به آن‌ها اعتماد دارید به اشتراک بگذارید؛ هر کس لینک را داشته باشد می‌تواند از همان سرور استفاده کند.")));
  const S = subs().filter((s) => s.id !== "free"), L = servers();
  el.append(sec("لینک‌های اشتراک"));
  if (!S.length) el.append(h("div", { class: "card empty" }, "لینک اشتراکی اضافه نشده است."));
  else el.append(card(...S.map((s) => row({ icon: "link", t1: s.name, t2: `${fa(L.filter((x) => x.sub === s.id).length)} کانفیگ`, end: h("span", { style: { display: "flex" } },
    h("button", { class: "ibtn", title: "کپی", onclick: () => copyText(s.url, "لینک اشتراک کپی شد"), html: icon("copy", 20) }),
    h("button", { class: "ibtn", title: "QR", onclick: () => showQr(s.name, s.url), html: icon("qr", 20) })) }))));
  el.append(h("div", { class: "sec", style: { display: "flex", alignItems: "center" } }, h("span", { style: { flex: 1 } }, "کانفیگ‌ها"),
    L.length ? h("button", { class: "chip on", style: { height: "36px" }, onclick: () => copyText(L.map((x) => x.raw).join("\n"), `${fa(L.length)} کانفیگ کپی شد`) }, "کپی همه") : null,
    L.length ? h("button", { class: "chip", style: { height: "36px" }, onclick: async () => { try { const p = await invoke("save_text", { name: "sabi-ping-configs.txt", content: L.map((x) => x.raw).join("\n") }); toast("ذخیره شد: " + p, 4000); } catch { toast("ذخیره نشد"); } } }, "ذخیره") : null));
  if (!L.length) el.append(h("div", { class: "card empty" }, "کانفیگی اضافه نشده است."));
  else { const c = card(); for (const s of L.slice(0, 300)) c.append(row({ icon: "plane", t1: s.name, t2: h("span", { class: "ltr" }, `${s.proto.toUpperCase()} · ${s.host}:${s.port}`), end: h("span", { style: { display: "flex" } },
    h("button", { class: "ibtn", title: "کپی", onclick: () => copyText(s.raw, "کانفیگ کپی شد"), html: icon("copy", 20) }),
    h("button", { class: "ibtn", title: "QR", onclick: () => showQr(s.name, s.raw), html: icon("qr", 20) })) })); el.append(c); }
  return el;
}

// ───── لاگ زنده (LiveLogPage) ─────
const lvl = (l) => (/error|fail|exited|refused|denied|panic/i.test(l) ? "e" : /warn/i.test(l) ? "w" : "i");
export function logsPage() {
  const el = h("div", { class: "page" });
  let follow = true, filter = "all", lines = [];
  const cnt = h("span", { class: "dim" });
  const box = h("div", { class: "logs" });
  const followBtn = h("button", { class: "ibtn" });
  const setFollow = (v) => { follow = v; followBtn.innerHTML = icon(v ? "pause" : "play", 22); followBtn.title = v ? "توقف دنبال کردن" : "دنبال کردن"; stat.textContent = v ? "دنبال کردن خودکار روشن" : "دنبال کردن متوقف"; };
  followBtn.onclick = () => setFollow(!follow);
  const stat = h("span", { class: "badge" });
  el.append(header("لاگ زنده", { actions: [followBtn,
    h("button", { class: "ibtn", title: "ذخیره‌ی فایل لاگ", onclick: () => saveLog(), html: icon("save", 22) }),
    h("button", { class: "ibtn", title: "کپی لاگ", onclick: () => copyText(lines.join("\n"), "لاگ کپی شد"), html: icon("copy", 22) })] }),
    sub("رویدادهای برنامه، موتورها و تونل، لحظه به لحظه"));
  el.append(h("div", { style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" } },
    chips([{ id: "all", label: "همه" }, { id: "e", label: "خطا" }, { id: "w", label: "هشدار" }], filter, (v) => { filter = v; render(); }, "soft"), h("span", { style: { flex: 1 } }), stat), box,
    h("div", { style: { display: "flex", justifyContent: "space-between", marginTop: "8px", fontSize: ".85em" } }, cnt, h("span", { class: "dim" }, "فقط در حافظه · ۲۰۰۰ رویداد آخر")));
  setFollow(true);
  function render() {
    const v = lines.filter((l) => filter === "all" || lvl(l) === filter || (filter === "w" && lvl(l) === "e"));
    cnt.textContent = `${fa(v.length)} رویداد`;
    box.innerHTML = v.length ? v.map((l) => { const k = lvl(l); return `<div style="color:${k === "e" ? "#FF8A80" : k === "w" ? "#FFD180" : "inherit"}">${esc(l)}</div>`; }).join("") : `<div style="opacity:.6">هنوز رویدادی ثبت نشده</div>`;
    if (follow) box.scrollTop = box.scrollHeight;
  }
  const pull = async () => { const l = await invoke("logs").catch(() => null); if (l && (l.length !== lines.length || l[l.length - 1] !== lines[lines.length - 1])) { lines = l.slice(-2000); render(); } };
  render(); pull();
  const t = setInterval(() => follow && pull(), 1000); onDispose(() => clearInterval(t));
  return el;
}
export async function saveLog() {
  const l = await invoke("logs").catch(() => []);
  const text = deviceInfo() + "\n\n" + (l || []).join("\n");
  try { const p = await invoke("save_text", { name: `sabi-ping-log-${new Date().toISOString().slice(0, 10)}.txt`, content: text }); toast("فایل لاگ ذخیره شد: " + p, 4000); return p; }
  catch { copyText(text, "لاگ در کلیپ‌بورد کپی شد"); }
}
function deviceInfo() {
  const p = P();
  return [`SABI PING ${VERSION} (Windows)`, `UA: ${navigator.userAgent}`, `Lang: ${navigator.language} · Screen: ${screen.width}x${screen.height}`,
    `State: ${C.state} · Engine: ${C.engine || "-"} · Mode: ${p.mode}`, `Selected: ${load("engine", "auto")} · Servers: ${servers().length} · Subs: ${subs().length}`,
    `Battery: ${p.battery} · KillSwitch: ${p.killSwitch} · IranDirect: ${p.bypassIran} · QUIC: ${p.blockQuic}`, `Last error: ${C.error || "-"}`].join("\n");
}
const load = (k, d) => { try { return JSON.parse(localStorage.getItem("sp2." + k)) ?? d; } catch { return d; } };

// ───── پشتیبانی و به‌روزرسانی (SupportPage) ─────
const newer = (a, b) => { const x = String(a).replace(/^v/, "").split(".").map(Number), y = String(b).replace(/^v/, "").split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
/** Latest GitHub release: version + the setup.exe link (or the release page). */
async function latestRelease() {
  const r = await http("GET", "https://api.github.com/repos/sabi-karami/SABI-PING/releases/latest", { headers: [["Accept", "application/vnd.github+json"], ["User-Agent", "SabiPing"]], proxy: true, timeout: 15 });
  const j = JSON.parse(r.body); const v = String(j.tag_name || "").replace(/^v/, "");
  if (!v) throw new Error("no release");
  const exe = (j.assets || []).find((a) => /setup.*\.exe$/i.test(a.name));
  return { v, url: exe?.browser_download_url || j.html_url || REPO + "/releases/latest" };
}
/** Quiet check shortly after start (at most every 12 h); offers the new setup once per version. */
export async function startupUpdateCheck() {
  try {
    const last = +(localStorage.getItem("upd.lastCheck") || 0);
    if (Date.now() - last < 12 * 3600e3) return;
    localStorage.setItem("upd.lastCheck", String(Date.now()));
    const rel = await latestRelease();
    if (!newer(rel.v, VERSION) || localStorage.getItem("upd.skipped") === rel.v) return;
    const ok = await confirmBox(`نسخه‌ی ${rel.v} صابی پینگ آماده است`, `نسخه‌ی فعلی شما ${VERSION} است. فایل نصب جدید دانلود شود؟ بعد از دانلود، آن را اجرا کنید تا برنامه روی همین نسخه به‌روز شود (تنظیمات و حساب‌ها حفظ می‌شوند).`, "دانلود");
    if (ok) openUrl(rel.url); else localStorage.setItem("upd.skipped", rel.v);
  } catch (e) { console.warn("update check", e); }
}

export function supportPage() {
  const el = h("div", { class: "page" });
  el.append(header("پشتیبانی و به‌روزرسانی"), sub("نسخه‌ی برنامه، تلگرام سازنده و گزارش مشکل"));
  el.append(h("div", { style: { background: "#000", borderRadius: "var(--r)", padding: "18px 0", display: "flex", flexDirection: "column", alignItems: "center" } },
    h("img", { src: "assets/img/brand_wordmark.png", alt: "SABI PING · صابی پینگ", style: { height: "170px", maxWidth: "92%", objectFit: "contain" } }),
    h("div", { style: { color: "#B8B8B8", fontSize: ".9em", marginTop: "6px" } }, "نسخه‌ی ", h("span", { class: "ltr" }, VERSION), " · متن‌باز (AGPL-3.0)"),
    h("div", { style: { marginTop: "8px", color: "#EDEBFF" } }, made())));
  const up = h("div");
  let state = { k: "idle" };
  const paintUp = () => {
    up.innerHTML = "";
    const r = state.k === "idle" ? row({ icon: "refresh", t1: "بررسی نسخه‌ی جدید", t2: "نسخه‌ی فعلی " + VERSION, onClick: check })
      : state.k === "busy" ? row({ icon: "refresh", t1: "در حال بررسی…", t2: "نسخه‌ی فعلی " + VERSION, end: spinner() })
      : state.k === "latest" ? row({ icon: "check", t1: "برنامه به‌روز است", t2: `نسخه‌ی ${VERSION} آخرین نسخه است`, onClick: check })
      : state.k === "new" ? row({ icon: "download", t1: `نسخه‌ی ${state.v} آماده است`, t2: "برای دانلود و نصب لمس کنید", onClick: () => openUrl(state.url) })
      : row({ icon: "warn", t1: "بررسی ناموفق بود", t2: "اتصال اینترنت را بررسی کنید و دوباره امتحان کنید", onClick: check, bad: true });
    up.append(card(r, row({ icon: "history", t1: "همه‌ی نسخه‌ها", t2: "صفحه‌ی انتشارها در GitHub", onClick: () => openUrl(REPO + "/releases") })));
  };
  async function check() {
    state = { k: "busy" }; paintUp();
    try {
      const rel = await latestRelease();
      state = newer(rel.v, VERSION) ? { k: "new", v: rel.v, url: rel.url } : { k: "latest" };
    } catch { state = { k: "err" }; }
    paintUp();
  }
  paintUp();
  el.append(sec("به‌روزرسانی"), up);
  el.append(sec("کمک و ارتباط"), card(
    row({ icon: "send", t1: "تلگرام صاحب کرمی", t2: h("span", { class: "ltr" }, TELEGRAM_ID), onClick: () => openUrl(TELEGRAM) }),
    row({ icon: "bug", t1: "گزارش مشکل", t2: "گزارش خطا، فایل لاگ و مشخصات دستگاه", onClick: () => router.go("report") })));
  el.append(...creatorGroup());
  el.append(sec("درباره"), card(
    row({ icon: "code", t1: "کد منبع", t2: h("span", { class: "ltr" }, "github.com/sabi-karami/SABI-PING"), onClick: () => openUrl(REPO) }),
    row({ icon: "doc", t1: "مجوزها", t2: "AGPL-3.0 و کتابخانه‌های متن‌باز", onClick: () => router.go("licenses") }),
    row({ icon: "globe", t1: "وب‌سایت صابی پینگ", t2: h("span", { class: "ltr" }, "sabiping.sahebkarami.ir"), onClick: () => openUrl(SITE) })),
    sec("داده‌ها"), note("نقشه: Natural Earth (مالکیت عمومی) · پرچم‌ها: flag-icons (MIT) · قلم: وزیرمتن (OFL)"));
  return el;
}

// ───── مجوزها ─────
export function licensesPage() {
  const el = h("div", { class: "page" });
  const box = h("div", { class: "card en", style: { padding: "16px", whiteSpace: "pre-wrap", direction: "ltr", textAlign: "left", fontSize: ".86em", lineHeight: 1.7, userSelect: "text", maxHeight: "calc(100vh - 260px)", overflowY: "auto" } }, "…");
  const show = (f) => fetch("assets/licenses/" + f).then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => (box.textContent = t)).catch(() => (box.textContent = "Not available."));
  el.append(header("مجوزها و کد منبع"), sub("صابی پینگ نرم‌افزار آزاد با مجوز AGPL-3.0 است. کد کامل: github.com/sabi-karami/SABI-PING"),
    chips([{ id: "NOTICE.md", label: "Notice" }, { id: "THIRD_PARTY_NOTICES.md", label: "Third-party" }, { id: "AGPL-3.0.txt", label: "AGPL-3.0" }], "NOTICE.md", show, "soft"), h("div", { style: { height: "10px" } }), box);
  show("NOTICE.md");
  return el;
}

// ───── گزارش مشکل (ReportPage) ─────
export function reportPage() {
  const el = h("div", { class: "page" });
  el.append(header("گزارش مشکل"), sub("همراه پیامتان در تلگرام بفرستید"),
    note("مشکل را کوتاه بنویسید: چه موتوری، چه شبکه‌ای (وای‌فای، مودم یا هات‌اسپات موبایل، کدام اپراتور) و چه چیزی دیدید. فایل لاگ را هم پیوست کنید. لاگ رمز یا کلید ندارد."));
  const logSub = h("span", null, "در حال آماده‌سازی…");
  invoke("logs").then((l) => (logSub.textContent = `${fa((l || []).length)} خط · ذخیره یا کپی`)).catch(() => (logSub.textContent = "—"));
  el.append(sec("پیوست‌ها"), card(
    row({ icon: "doc", t1: "فایل لاگ", t2: logSub, end: h("span", { style: { display: "flex", gap: "6px" } },
      h("button", { class: "chip on", style: { height: "36px" }, onclick: () => saveLog() }, "ذخیره"),
      h("button", { class: "chip", style: { height: "36px" }, onclick: async () => { const l = await invoke("logs").catch(() => []); copyText(deviceInfo() + "\n\n" + (l || []).join("\n"), "لاگ کپی شد"); } }, "کپی")) }),
    row({ icon: "bug", t1: "گزارش خطای برنامه", t2: C.error ? "آخرین گزارش خطا؛ برای کپی لمس کنید" : "هنوز خطایی ثبت نشده است", onClick: () => C.error && copyText(`${C.errorCode}: ${C.error}\n${JSON.stringify(C.tries)}`, "گزارش خطا کپی شد") }),
    row({ icon: "desktop", t1: "مشخصات دستگاه", t2: h("span", { class: "ltr" }, `Windows · ${navigator.language} · ${screen.width}×${screen.height}`), onClick: () => copyText(deviceInfo(), "مشخصات کپی شد") })));
  el.append(sec("ارسال"), card(
    row({ icon: "send", t1: "ارسال در تلگرام", t2: h("span", { class: "ltr" }, TELEGRAM_ID), onClick: () => openUrl(TELEGRAM) }),
    row({ icon: "github", t1: "ثبت در GitHub", t2: "Issues در مخزن صابی پینگ", onClick: () => openUrl(REPO + "/issues/new") }),
    row({ icon: "list", t1: "لاگ زنده", t2: "رویدادهای اتصال را همین حالا ببینید", onClick: () => router.go("logs") })));
  return el;
}

// ───── باتری و مصرف (BatteryPage) ─────
const BAT_TEXT = {
  balanced: "همه‌چیز روشن است: پینگ خودکار سرورها، بررسی سلامت تونل و انیمیشن‌ها. برای وقتی که لپ‌تاپ به برق وصل است.",
  low: "پینگ پس‌زمینه خاموش می‌شود، سلامت تونل با فاصله‌ی بیشتر بررسی می‌شود و انیمیشن‌ها کوتاه می‌شوند. اتصال همان‌قدر امن است.",
  ultra: "هیچ بررسی دوره‌ای و انیمیشنی اجرا نمی‌شود؛ صابی پینگ فقط وقتی لازم باشد کاری انجام می‌دهد. برای سفر یا شارژ کم.",
};
export function batteryPage() {
  const el = h("div", { class: "page" });
  const paint = () => {
    const p = P(), l = look(); el.innerHTML = "";
    el.append(header("باتری و مصرف"), sub("تغییرات فوراً ذخیره می‌شوند"));
    el.append(sec("حالت مصرف"), card(h("div", { style: { padding: "12px" } }, seg(POWER.map((x) => ({ id: x.id, label: x.label })), p.battery, (v) => { setPower(v); paint(); }, true),
      h("div", { class: "dim", style: { fontSize: ".88em", marginTop: "10px", lineHeight: 1.8 } }, BAT_TEXT[p.battery] || BAT_TEXT.balanced))));
    el.append(sec("صرفه‌جویی جزئی"), card(
      swRow({ icon: "radar", t1: "بررسی سبک تونل", t2: "سلامت اتصال با فاصله‌ی بیشتر بررسی می‌شود", value: !!p.lightProbe, onChange: (v) => setP({ lightProbe: v }) }),
      swRow({ icon: "eye", t1: "بدون انیمیشن", t2: "نقشه، دکمه‌ی اتصال و صفحه‌ها بدون حرکت نمایش داده می‌شوند", value: l.anim === "off", onChange: (v) => setLook({ anim: v ? "off" : "full" }) }),
      swRow({ icon: "desktop", t1: "اجرا با ویندوز", t2: "اگر نمی‌خواهید صابی پینگ همیشه در پس‌زمینه باشد خاموشش کنید", value: p.autostart, onChange: async (v, s) => { try { await invoke("set_autostart", { on: v }); setP({ autostart: v }); } catch { s.set(!v); } } })),
      note("مصرف واقعی باتری بیشتر به موتور بستگی دارد: Xray و WireGuard سبک‌ترند، Tor و Psiphon + WARP به خاطر چند لایه بودن مصرف بیشتری دارند."));
  };
  paint(); return el;
}
