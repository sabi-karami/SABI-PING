// SABI PING Desktop — Flux, clean IP scanner, game DNS, route test and SNI finder (Android tool screens). © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, fa, toast, confirmBox, prompt, invoke, load, save, countryName, flagImg } from "../core.js";
import { CF_RANGES, GAME_DNS, SNI_LIST } from "../data.js";
import { EP, setEP, networkKey } from "../conn.js";
import { servers, setServers, xsel, ccOf, healthy } from "../servers.js";
import { flux, isCdn, withAddress, sniOf, cleanIps, setCleanIps, cleanOn } from "../flux.js";
import { onDispose, header, card, sec, note, row, swRow, seg, chips, btn, badge } from "../ui.js";

const page = (title, sub, ...body) => h("div", { class: "page" }, header(title), sub ? h("div", { class: "psub", style: { marginTop: "-6px" } }, sub) : null, ...body);
const status = () => h("div", { class: "note", style: { minHeight: "1.4em" } });
let alive = true; const guard = () => { alive = true; onDispose(() => (alive = false)); };

// ───────────── Flux ─────────────
export function fluxPage() {
  const el = h("div");
  const paint = () => {
    const f = flux(); el.innerHTML = "";
    const ccs = [...new Set(servers().map(ccOf).filter(Boolean))].sort();
    el.append(card(swRow({ icon: "sparkle", t1: "Flux فعال", t2: "در حالت هوشمند، فقط کانفیگ‌های مطابق انتخاب شما امتحان می‌شوند", value: f.enabled, onChange: (v) => { setEP("flux", { enabled: v }); paint(); } })),
      sec("کشور"), chips([{ id: "", label: "هر کشوری" }, ...ccs.map((c) => ({ id: c, label: countryName(c) }))], f.country, (v) => setEP("flux", { country: v }), "wrap"),
      sec("نسخه‌ی IP"), seg([{ id: "both", label: "هر دو" }, { id: "v4", label: "IPv4" }, { id: "v6", label: "IPv6" }], f.ip, (v) => setEP("flux", { ip: v })),
      sec("رقابت هم‌زمان"), seg([2, 4, 6, 8].map((n) => ({ id: n, label: fa(n) })), +f.race, (v) => { setEP("flux", { race: v }); setEP("xray", { top: v }); }),
      sec("تعویض خودکار پس از خطا"), seg([1, 2, 3].map((n) => ({ id: n, label: fa(n) + " بار" })), +f.failover, (v) => setEP("flux", { failover: v })),
      card(row({ icon: "restore", t1: "پاک کردن حافظه‌ی Flux", t2: "بهترین کانفیگ ذخیره‌شده برای هر شبکه فراموش می‌شود", onClick: async () => {
        if (!(await confirmBox("پاک کردن حافظه", "حافظه‌ی شبکه‌ها پاک شود؟"))) return;
        save("netbest", {}); save("servers", servers().map((s) => ({ ...s, ping: null, tested: 0 }))); toast("پاک شد");
      } })),
      note("Flux روی موتور Xray کار می‌کند. اگر کانفیگی با شرط شما نباشد، از همه‌ی کانفیگ‌ها استفاده می‌شود."));
  };
  paint();
  return page("Flux", "کشور و نسخه‌ی IP را بگویید؛ بقیه با Flux", el);
}

// ───────────── Clean IP scanner ─────────────
function randIp(cidr) {
  const [base, bits] = cidr.split("/"); const b = base.split(".").map(Number);
  const n = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0, size = 2 ** (32 - +bits);
  const v = (n + 1 + Math.floor(Math.random() * (size - 2))) >>> 0;
  return [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join(".");
}
export function cleanipPage() {
  guard();
  const st = status(), list = card(); let running = false;
  const show = async () => {
    const k = (await networkKey()) || "_", l = cleanIps()[k] || [];
    list.innerHTML = "";
    if (!l.length) list.append(row({ icon: "radar", t1: "هنوز اسکنی نشده", t2: "روی «شروع اسکن» بزنید" }));
    l.forEach((x, i) => list.append(row({ icon: "dns", t1: h("span", { class: "ltr" }, x.ip), t2: i === 0 ? "بهترین" : null, end: fa(x.ms) + " ms", onClick: () => navigator.clipboard?.writeText(x.ip).then(() => toast("کپی شد")) })));
  };
  const scan = async () => {
    if (running) return; running = true;
    try {
      const sni = (servers().map((s) => s.outbound).filter(isCdn).map(sniOf)[0]) || "speed.cloudflare.com";
      const ips = []; for (let i = 0; i < 600; i++) ips.push(randIp(CF_RANGES[i % CF_RANGES.length]));
      let tcp = [];
      for (let i = 0; i < ips.length && alive; i += 150) {
        st.textContent = `پینگ TCP ${fa(i)}/${fa(ips.length)}`;
        const r = await invoke("tcp_ping", { targets: ips.slice(i, i + 150).map((x) => x + ":443"), timeoutMs: 1500 }).catch(() => []);
        r.forEach((ms, k) => ms != null && tcp.push({ ip: ips[i + k], ms }));
      }
      tcp.sort((a, b) => a.ms - b.ms); tcp = tcp.slice(0, 40);
      const ok = [];
      for (let i = 0; i < tcp.length && alive; i += 8) {
        st.textContent = `بررسی HTTPS ${fa(i)}/${fa(tcp.length)}`;
        await Promise.all(tcp.slice(i, i + 8).map(async (x) => {
          const t0 = performance.now();
          try { const r = await invoke("http_request", { req: { method: "GET", url: `https://${sni}/cdn-cgi/trace`, headers: [], body: null, resolve: x.ip, proxy: false, timeout: 5 } });
            if (/colo=/.test(r.body || "")) ok.push({ ip: x.ip, ms: Math.round(performance.now() - t0) }); } catch {}
        }));
      }
      ok.sort((a, b) => a.ms - b.ms);
      setCleanIps((await networkKey()) || "_", ok.slice(0, 20));
      st.textContent = ok.length ? `${fa(ok.length)} آی‌پی تمیز پیدا شد` : "آی‌پی تمیزی پیدا نشد؛ دوباره امتحان کنید";
      show();
    } finally { running = false; }
  };
  show();
  return page("اسکنر آی‌پی تمیز", "آی‌پی‌های سالم کلودفلر روی همین شبکه",
    card(swRow({ icon: "radar", t1: "استفاده از بهترین آی‌پی", t2: "آدرس کانفیگ‌های CDN (WS/gRPC/XHTTP + TLS) با بهترین آی‌پی جایگزین می‌شود", value: cleanOn(), onChange: (v) => save("cleanip.apply", v) })),
    h("div", { class: "btnrow" }, btn("شروع اسکن", scan, "", "radar")), st, sec("نتیجه برای این شبکه"), list,
    note("نتیجه برای هر شبکه جداگانه ذخیره می‌شود. اسکن از اینترنت مستقیم انجام می‌شود؛ بهتر است قبل از اسکن قطع باشید."));
}

// ───────────── Game DNS ─────────────
export function gamednsPage() {
  guard();
  const st = status(), list = card();
  const all = () => [...GAME_DNS, ...load("gamedns.custom", [])];
  const paint = (res = load("gamedns.res", {})) => {
    const cur = load("gamedns.on", null); list.innerHTML = "";
    for (const d of all()) {
      const ms = res[d.name];
      list.append(row({ icon: "dns", t1: d.name, t2: h("span", { class: "ltr" }, d.ips.join("  ·  ")), end: cur === d.name ? badge("فعال") : ms === undefined ? null : ms == null ? "—" : fa(ms) + " ms",
        onClick: () => apply(d) }));
    }
  };
  const apply = async (d) => {
    try { await invoke("set_dns", { servers: d ? d.ips : [] }); save("gamedns.on", d ? d.name : null); toast(d ? "DNS روی " + d.name + " تنظیم شد" : "DNS به حالت خودکار برگشت"); paint(); }
    catch (e) {
      if (String(e).includes("NEED_ADMIN")) { if (await confirmBox("نیاز به دسترسی مدیر", "برای تغییر DNS ویندوز، صابی پینگ باید با دسترسی Administrator اجرا شود. اجرای دوباره؟")) invoke("relaunch_admin").catch(() => {}); }
      else toast("خطا: " + e);
    }
  };
  const bench = async () => {
    st.textContent = "در حال اندازه‌گیری…";
    const ds = all(); const r = await invoke("dns_bench", { servers: ds.map((d) => d.ips[0]) }).catch(() => []);
    const res = {}; ds.forEach((d, i) => (res[d.name] = r[i] ?? null)); save("gamedns.res", res);
    const best = ds.filter((d) => res[d.name] != null).sort((a, b) => res[a.name] - res[b.name])[0];
    st.textContent = best ? "سریع‌ترین: " + best.name : "پاسخی نیامد"; paint(res);
  };
  const add = async () => {
    const v = await prompt("DNS دلخواه", "نام و آی‌پی‌ها، مثلاً: MyDNS 1.2.3.4 5.6.7.8"); if (!v) return;
    const parts = v.trim().split(/\s+/), ips = parts.filter((p) => /^[\d.:a-f]+$/i.test(p) && /[.:]/.test(p)), name = parts.filter((p) => !ips.includes(p)).join(" ") || ips[0];
    if (!ips.length) return toast("آی‌پی معتبر نیست");
    save("gamedns.custom", [...load("gamedns.custom", []), { name, ips }]); paint();
  };
  paint();
  return page("DNS بازی", "سریع‌ترین DNS را پیدا و روی ویندوز تنظیم کنید",
    h("div", { class: "btnrow" }, btn("اندازه‌گیری سرعت", bench, "", "speed"), btn("افزودن", add, "soft", "add"), btn("بازگشت به خودکار", () => apply(null), "ghost")), st, list,
    note("فقط DNS عوض می‌شود و ترافیک بازی مستقیم می‌رود، پس پینگ پایین می‌ماند. تغییر DNS ویندوز نیاز به اجرای برنامه با دسترسی مدیر دارد."));
}

// ───────────── Route test & SNI finder ─────────────
const FPS = ["chrome", "firefox", "safari", "edge", "ios", "android", "randomized"];
function baseServer() {
  const all = servers(), sel = xsel();
  return (sel.kind === "server" && all.find((s) => s.id === sel.id)) || healthy(all)[0] || all[0] || null;
}
function variants(s, kind) {
  const out = [], ob = s.outbound, st = ob.streamSettings || {};
  const tls = st.security === "tls" ? "tlsSettings" : st.security === "reality" ? "realitySettings" : null;
  const mk = (label, f) => { const o = JSON.parse(JSON.stringify(ob)); f(o); out.push({ label, outbound: o }); };
  if (kind === "sni") {
    if (!tls) return out;
    for (const sni of SNI_LIST) mk("SNI " + sni, (o) => { o.streamSettings[tls].serverName = sni; });
    return out;
  }
  mk("کانفیگ اصلی", () => {});
  if (tls) for (const fp of FPS) mk("Fingerprint " + fp, (o) => { o.streamSettings[tls].fingerprint = fp; });
  if (isCdn(ob)) for (const x of (cleanIps()._ || Object.values(cleanIps()).flat()).slice(0, 5)) out.push({ label: "آی‌پی تمیز " + x.ip, outbound: withAddress(ob, x.ip) });
  return out;
}
function testerPage(kind) {
  guard();
  const st = status(), list = card(), s = baseServer();
  const use = (v) => {
    const id = s.id + "|" + v.label, all = servers().filter((x) => x.id !== id);
    all.unshift({ ...s, id, name: s.name + " · " + v.label, outbound: v.outbound, ping: v.ms ?? null, tested: Date.now(), added: Date.now() });
    setServers(all); save("xsel", { kind: "server", id }); toast("به سرورها اضافه و انتخاب شد");
  };
  const run = async () => {
    if (!s) return;
    const vs = variants(s, kind); if (!vs.length) { st.textContent = "این کانفیگ TLS ندارد؛ SNI قابل تغییر نیست"; return; }
    st.textContent = `آزمایش ${fa(vs.length)} حالت…`;
    const r = await invoke("test_servers", { outbounds: vs.map((v) => v.outbound) }).catch(() => []);
    vs.forEach((v, i) => (v.ms = r[i] ?? null));
    vs.sort((a, b) => (a.ms > 0 ? a.ms : 1e9) - (b.ms > 0 ? b.ms : 1e9));
    const good = vs.filter((v) => v.ms > 0).length;
    st.textContent = good ? `${fa(good)} حالت کار کرد` : "هیچ حالتی جواب نداد";
    list.innerHTML = "";
    for (const v of vs) list.append(row({ icon: v.ms > 0 ? "check" : "close", bad: !(v.ms > 0), t1: h("span", { class: "ltr" }, v.label), t2: v.ms > 0 ? fa(v.ms) + " ms" : "ناموفق",
      end: v.ms > 0 ? btn("استفاده", (e) => { e.stopPropagation(); use(v); }, "sm") : null }));
  };
  const body = s ? [card(row({ icon: "server", t1: s.name, t2: h("span", { class: "ltr" }, s.host + ":" + s.port), end: flagImg(ccOf(s)) })),
    h("div", { class: "btnrow" }, btn("شروع آزمایش", run, "", "play")), st, list]
    : [note("اول یک سرور اضافه یا انتخاب کنید.")];
  return kind === "sni"
    ? page("یابنده‌ی SNI", "SNIهای مختلف را روی کانفیگ انتخابی امتحان می‌کند", ...body)
    : page("تست مسیر", "حالت‌های مختلف کانفیگ انتخابی (Fingerprint، آی‌پی تمیز) را می‌سنجد", ...body);
}
export const routetestPage = () => testerPage("route");
export const sniPage = () => testerPage("sni");
