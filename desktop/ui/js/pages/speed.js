// SABI PING Desktop — «تست سرعت», exactly SpeedTab.kt: Ookla / Shatel, log gauge, metrics, route, history chart.
// © 2026 Saheb Karami — AGPL-3.0-or-later
import { h, icon, fa, invoke, hasBackend, load, save, sleep, fetchText, countryName } from "../core.js";
import { SPEED_SERVERS, engineName } from "../data.js";
import { C, onConn } from "../conn.js";
import { onDispose, card } from "../ui.js";

const TICKS = [0, 1, 5, 10, 50, 100, 250, 500, 1000];
const UP = "#6AA8FF";
const frac = (m) => (m > 0 ? Math.min(1, Math.max(0, Math.log10(1 + Math.min(m, 1000)) / Math.log10(1001))) : 0);
export const mbps = (v) => (v == null ? "—" : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
const hist = () => load("speed.hist", []);
function dayFa(ms) {
  const a = new Date(ms); a.setHours(0, 0, 0, 0); const b = new Date(); b.setHours(0, 0, 0, 0);
  const d = Math.round((b - a) / 864e5); return d === 0 ? "امروز" : d === 1 ? "دیروز" : fa(d) + " روز پیش";
}
const timeLabel = (ms) => { const d = new Date(ms); return `${dayFa(ms)} ${fa(String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"))}`; };

// runner state survives tab switches (like SpeedTestRunner)
const R = { phase: "idle", provider: "ookla", server: null, live: 0, ping: null, jitter: null, down: null, up: null, error: "", via: false, engine: null };
const fns = new Set(); const emit = () => fns.forEach((f) => f());
let runId = 0;

async function findOokla(my) {
  const body = await fetchText(SPEED_SERVERS.ookla);
  const list = JSON.parse(body).filter((s) => s && s.host).slice(0, 10);
  if (!list.length) throw "سرور Ookla پیدا نشد";
  const cand = list.slice(0, 5);
  const lat = await Promise.all(cand.map((s) => invoke("speed_probe", { url: `https://${s.host}/hello?nocache=%s` }).catch(() => null)));
  if (my !== runId) return null;
  let best = -1; lat.forEach((v, i) => { if (v && (best < 0 || v < lat[best])) best = i; });
  if (best < 0) throw "هیچ سرور Ookla جواب نداد";
  const s = cand[best], base = `https://${s.host}`;
  return { label: `${s.sponsor || ""} · ${s.name || ""}`.replace(/^ · /, ""), latency: lat[best], ping: `${base}/hello?nocache=%s`, down: `${base}/download?nocache=%s&size=25000000`, up: `${base}/upload?nocache=%s` };
}
async function findShatel(my) {
  for (const prefix of ["backend/", ""]) {
    const base = SPEED_SERVERS.shatel + prefix;
    const ms = await invoke("speed_probe", { url: `${base}empty.php?r=%s` }).catch(() => null);
    if (my !== runId) return null;
    if (ms) return { label: "شاتل · تهران", latency: ms, ping: `${base}empty.php?r=%s`, down: `${base}garbage.php?r=%s&ckSize=100`, up: `${base}empty.php?r=%s` };
  }
  throw "سرور شاتل جواب نداد";
}

export async function startSpeed(provider) {
  const my = ++runId;
  Object.assign(R, { phase: "finding", provider, server: null, live: 0, ping: null, jitter: null, down: null, up: null, error: "", via: C.state === "on", engine: C.state === "on" ? C.engine : null });
  emit();
  if (!hasBackend) { Object.assign(R, { phase: "error", error: "برنامه باید داخل ویندوز اجرا شود" }); emit(); return; }
  try {
    const srv = provider === "ookla" ? await findOokla(my) : await findShatel(my);
    if (!srv || my !== runId) return;
    R.server = srv; R.phase = "ping"; emit();
    await invoke("speed_start", { pingUrl: srv.ping, downUrl: srv.down, upUrl: srv.up });
    while (my === runId) {
      await sleep(250);
      const s = await invoke("speed_status").catch(() => null);
      if (!s || my !== runId) continue;
      Object.assign(R, { live: s.mbps || 0, ping: s.ping ?? R.ping, jitter: s.jitter ?? R.jitter, down: s.down ?? R.down, up: s.up ?? R.up, via: !!s.viaTunnel });
      if (s.phase === "ping" || s.phase === "download" || s.phase === "upload") { R.phase = s.phase; emit(); continue; }
      if (s.phase === "done") {
        R.phase = "done"; R.live = 0;
        const rec = { provider, server: srv.label, down: R.down || 0, up: R.up || 0, ping: R.ping, jitter: R.jitter, via: R.via, engine: R.engine, cc: C.cc || "", at: Date.now() };
        save("speed.hist", [rec, ...hist()].slice(0, 50));
        emit(); return;
      }
      if (s.phase === "error") { Object.assign(R, { phase: "error", error: s.error || "تست سرعت انجام نشد" }); emit(); return; }
      if (s.phase === "idle") { R.phase = "idle"; emit(); return; }
    }
  } catch (e) { if (my === runId) { Object.assign(R, { phase: "error", error: String(e?.message || e) }); emit(); } }
}
export function cancelSpeed() { runId++; invoke("speed_cancel").catch(() => {}); Object.assign(R, { phase: "idle", live: 0 }); emit(); }
const running = () => ["finding", "ping", "download", "upload"].includes(R.phase);

function gaugeSvg(value, phase) {
  const W = 380, H = 250, cx = W / 2, cy = H * 0.66, r = Math.min(W / 2.2, H * 0.62), sw = 18;
  const f = frac(value), color = phase === "upload" ? UP : "var(--accent)";
  const pt = (a, rr) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  const arc = (t) => { const a0 = Math.PI, a1 = Math.PI + Math.PI * t; const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M${x0} ${y0} A${r} ${r} 0 ${t > 1 ? 1 : 0} 1 ${x1} ${y1}`; };
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"><defs><linearGradient id="gg" x1="0" x2="1"><stop offset="0" stop-color="${color}" stop-opacity=".5"/><stop offset="1" stop-color="${color}"/></linearGradient></defs>`;
  s += `<path d="${arc(1)}" fill="none" stroke="var(--surfaceHigh)" stroke-width="${sw}" stroke-linecap="round"/>`;
  if (f > 0.002) { s += `<path d="${arc(f)}" fill="none" stroke="url(#gg)" stroke-width="${sw}" stroke-linecap="round"/>`; const [dx, dy] = pt(Math.PI + Math.PI * f, r); s += `<circle cx="${dx}" cy="${dy}" r="${sw * 0.55}" fill="${color}"/>`; }
  for (let i = 0; i <= 60; i++) {
    const a = Math.PI + Math.PI * (i / 60), r1 = r - sw * 1.2, r2 = r1 - (i % 5 === 0 ? 10 : 5);
    const [x1, y1] = pt(a, r1), [x2, y2] = pt(a, r2);
    s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--faint)" stroke-opacity="${i % 5 === 0 ? 0.7 : 0.35}" stroke-width="1.5"/>`;
  }
  for (const t of TICKS) { const [x, y] = pt(Math.PI + Math.PI * frac(t), r - 56); s += `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="10.5" fill="var(--dim)" font-family="V">${t}</text>`; }
  return s + "</svg>";
}

export default function speed() {
  const el = h("div", { class: "page" });
  let provider = R.provider;
  const metric = (ico, label, value, unit, tint) => h("div", { class: "card stat" },
    h("div", { class: "k" }, label, h("span", { style: { color: tint, display: "contents" }, html: icon(ico, 18) })),
    h("div", { style: { marginTop: "auto", display: "flex", alignItems: "baseline", gap: "6px", direction: "ltr", justifyContent: "flex-end" } },
      h("b", { style: { fontSize: "1.95em", lineHeight: 1 } }, value), h("span", { class: "dim" }, unit)));
  const info = (k, v) => h("div", { class: "kv" }, h("span", { class: "k" }, k), h("span", { class: "v", style: { textAlign: "start", whiteSpace: "normal" } }, v));

  let gaugeBox = null;
  function paintGauge() {
    if (!gaugeBox) return;
    const mine = R.provider === provider, ph = mine ? R.phase : "idle";
    const run = mine && running();
    const value = run ? R.live : ph === "done" ? R.down || 0 : 0;
    gaugeBox.querySelector(".gsv").innerHTML = gaugeSvg(value, ph);
    const go = gaugeBox.querySelector(".go2");
    go.style.background = `radial-gradient(circle, ${ph === "upload" ? UP : "var(--accent)"} 0%, color-mix(in srgb, ${ph === "upload" ? UP : "var(--accent)"} 75%, #000) 100%)`;
    go.innerHTML = "";
    if (run) go.append(h("b", { class: "ltr", style: { fontSize: "28px" } }, mbps(R.live)), h("small", null, { finding: "یافتن سرور", ping: "پینگ", download: "دانلود Mbps", upload: "آپلود Mbps" }[ph]));
    else go.append(h("b", { style: { fontSize: "26px" } }, ph === "done" ? "دوباره" : "شروع"));
  }
  function paint() {
    el.innerHTML = "";
    const run = running(), mine = R.provider === provider, H = hist(), last = H.find((x) => x.provider === provider);
    el.append(h("div", { class: "ptitle" }, "تست سرعت"));
    const tabs = h("div", { class: "card", style: { display: "flex", padding: "6px", gap: "4px" } });
    for (const [id, t, ico] of [["ookla", "Ookla", "globe"], ["shatel", "شاتل (داخلی)", "city"]]) {
      const on = id === provider;
      tabs.append(h("button", { style: { flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", padding: "11px 0", borderRadius: "14px", background: on ? "color-mix(in srgb, var(--accent) 16%, transparent)" : "none", color: on ? "var(--accent)" : "var(--dim)", fontWeight: on ? 700 : 500 },
        onclick: () => { if (running()) return; provider = id; R.provider = id; R.phase = "idle"; R.server = null; paint(); } }, h("span", { style: { display: "contents" }, html: icon(ico, 18) }), t));
    }
    el.append(tabs);
    const srv = mine ? R.server : null;
    el.append(h("div", { class: "card row static", style: { marginTop: "12px" } },
      h("span", { class: "ic", html: icon("server", 24) }),
      h("span", { class: "tx" }, h("div", { class: "t1" }, srv ? (provider === "ookla" ? "Ookla · " : "") + srv.label : provider === "ookla" ? "Ookla Speedtest" : "شاتل · speed-interior.shatel.ir"),
        h("div", { class: "t2" }, provider === "ookla" ? "انتخاب خودکار نزدیک‌ترین سرور با پینگ واقعی" : "سرور سرعت‌سنج داخلی شاتل (LibreSpeed)")),
      srv?.latency ? h("span", { class: "ping g" }, srv.latency + " ms") : null));
    gaugeBox = h("div", { class: "gauge2" }, h("div", { class: "gsv" }),
      h("button", { class: "go2", onclick: () => (running() ? cancelSpeed() : startSpeed(provider)) }));
    el.append(gaugeBox); paintGauge();
    const tunnel = C.state === "on";
    el.append(h("div", { class: "hint" + (tunnel ? " on" : "") }, h("span", { style: { display: "contents" }, html: icon(tunnel ? "shield" : "shieldWarn", 20) }),
      tunnel ? `متصل از طریق ${engineName(C.engine)}؛ سرعت از داخل تونل اندازه‌گیری می‌شود` : "بدون تونل؛ سرعت اینترنت مستقیم شما اندازه‌گیری می‌شود"));
    if (mine && R.phase === "error") el.append(h("div", { class: "bad", style: { textAlign: "center", marginTop: "6px", fontSize: ".92em" } }, R.error));
    el.append(h("div", { class: "sec2" }, "آخرین نتیجه", last ? h("span", { class: "end" }, timeLabel(last.at)) : null));
    const live = mine && R.phase !== "idle";
    const v = live ? { down: R.down, up: R.up, ping: R.ping, jitter: R.jitter } : last || {};
    el.append(h("div", { class: "grid2" }, metric("download", "دانلود", mbps(v.down), "Mbps", "var(--accent)"), metric("upload", "آپلود", mbps(v.up), "Mbps", UP)),
      h("div", { class: "grid2" }, metric("swap", "پینگ", v.ping != null ? String(Math.round(v.ping)) : "—", "ms", "var(--dim)"), metric("waves", "جیتر", v.jitter != null ? String(Math.round(v.jitter)) : "—", "ms", "var(--dim)")));
    const via = live ? R.via : last?.via, eng = live ? R.engine : last?.engine, cc = live ? C.cc : last?.cc;
    el.append(card(info("سرور", (live ? R.server?.label : last?.server) || "—"),
      info("مسیر", via ? `ایران ← تونل ${eng ? engineName(eng) : ""} ← ${cc && cc !== "IR" ? countryName(cc) : "خارج"}` : "مستقیم (بدون تونل)")));
    if (H.length) {
      el.append(h("div", { class: "sec2" }, "نتایج قبلی", h("span", { class: "end", style: { display: "flex", alignItems: "center", gap: "4px" } },
        h("i", { style: { width: "8px", height: "8px", borderRadius: "50%", background: "var(--accent)" } }), "دانلود", h("i", { style: { width: "8px", height: "8px", borderRadius: "50%", background: UP, marginInlineStart: "10px" } }), "آپلود")));
      el.append(h("div", { class: "card", style: { height: "150px", padding: "16px" }, html: chart(H.slice(0, 12).reverse()) }));
      const list = h("div", { class: "card", style: { marginTop: "12px" } });
      for (const r of H.slice(0, 10)) list.append(h("div", { class: "row static" }, h("span", { class: "ic", style: { width: "40px", height: "40px" }, html: icon("speed", 22) }),
        h("span", { class: "tx" }, h("div", { class: "t1", style: { fontSize: "1em" } }, (r.provider === "ookla" ? "Ookla · " : "") + r.server), h("div", { class: "t2" }, `${timeLabel(r.at)} · ${r.via ? (r.engine ? engineName(r.engine) : "تونل") : "بدون تونل"}`)),
        h("div", { style: { textAlign: "end", direction: "ltr" } }, h("div", { class: "acc", style: { fontWeight: 700 } }, "↓ " + mbps(r.down)), h("div", { class: "dim", style: { fontSize: ".85em" } }, "↑ " + mbps(r.up) + " Mbps"))));
      el.append(list);
      el.append(h("button", { class: "btn bad block", style: { marginTop: "12px", background: "none" }, onclick: () => { save("speed.hist", []); paint(); } }, "پاک کردن نتایج", h("span", { style: { display: "contents" }, html: icon("del", 20) })));
    }
  }
  function chart(pts) {
    const W = 340, Hh = 118; if (!pts.length) return "";
    const max = Math.max(1, ...pts.map((p) => Math.max(p.down, p.up))), n = pts.length;
    const x = (i) => (n === 1 ? W / 2 : W - (i * W) / (n - 1)), y = (v) => Hh - (v / max) * Hh * 0.9;
    let s = `<svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" style="width:100%;height:100%;overflow:visible">`;
    for (let g = 1; g <= 3; g++) s += `<line x1="0" x2="${W}" y1="${(Hh * g) / 4}" y2="${(Hh * g) / 4}" stroke="var(--stroke)" stroke-width="1"/>`;
    for (const [k, c] of [["down", "var(--accent)"], ["up", UP]]) {
      s += `<polyline fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${pts.map((p, i) => `${x(i)},${y(p[k])}`).join(" ")}"/>`;
      s += `<circle cx="${x(n - 1)}" cy="${y(pts[n - 1][k])}" r="4" fill="${c}"/>`;
    }
    return s + "</svg>";
  }
  paint();
  const sig = () => [R.phase, R.provider, R.ping, R.jitter, R.down, R.up, R.server?.label, R.error].join("|");
  let lastSig = sig();
  const f = () => { const s = sig(); if (s !== lastSig) { lastSig = s; paint(); } else paintGauge(); };
  fns.add(f); onDispose(() => fns.delete(f));
  let ls = C.state; onDispose(onConn(() => { if (C.state !== ls) { ls = C.state; if (!running()) paint(); } }));
  return el;
}
