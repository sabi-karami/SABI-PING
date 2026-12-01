// SABI PING Desktop — the Android home-screen map (assets/map/world50.bin) drawn as SVG.
// Same file format, mercator projection and camera as WorldMap.kt. © 2026 Saheb Karami — AGPL-3.0-or-later

const mercX = (lon) => (lon * Math.PI) / 180;
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
let cache = null;

export async function loadMap() {
  if (cache) return cache;
  const buf = await (await fetch("assets/map/world50.bin")).arrayBuffer();
  const dv = new DataView(buf); let o = 0;
  const u8 = new Uint8Array(buf);
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== "SMAP") throw new Error("bad map");
  o = 5;
  const count = dv.getUint16(o, true); o += 2;
  const varint = () => { let r = 0, s = 0; for (;;) { const b = u8[o++]; r |= (b & 0x7f) << s; if (!(b & 0x80)) return r >>> 0; s += 7; } };
  const unzig = (v) => (v >>> 1) ^ -(v & 1);
  const i32 = () => { const v = dv.getInt32(o, true); o += 4; return v / 100; };
  const countries = {};
  for (let c = 0; c < count; c++) {
    const iso = String.fromCharCode(u8[o], u8[o + 1]); o += 2;
    const lx = i32(), ly = i32(), b0 = i32(), b1 = i32(), b2 = i32(), b3 = i32();
    const rings = varint();
    let d = "", minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (let r = 0; r < rings; r++) {
      const n = varint(); let x = 0, y = 0;
      for (let i = 0; i < n; i++) {
        x += unzig(varint()); y += unzig(varint());
        const px = mercX(x / 100), py = -mercY(y / 100);
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
        d += (i ? "L" : "M") + px.toFixed(4) + " " + py.toFixed(4);
      }
      d += "Z";
    }
    const prev = countries[iso];
    const bounds = prev ? [Math.min(prev.bounds[0], minX), Math.min(prev.bounds[1], minY), Math.max(prev.bounds[2], maxX), Math.max(prev.bounds[3], maxY)] : [minX, minY, maxX, maxY];
    countries[iso] = {
      iso, d: (prev ? prev.d : "") + d, bounds,
      home: prev ? prev.home : [mercX(b0), -mercY(b3), mercX(b2), -mercY(b1)],
      label: prev ? prev.label : [mercX(lx), -mercY(ly)],
    };
  }
  cache = { countries, list: Object.values(countries).sort((a, b) => (a.iso < b.iso ? -1 : 1)) };
  return cache;
}

/** Camera exactly like cameraFor(): fit the focus with context, focus left of centre. */
export function viewFor(map, focus, w, h) {
  const f = map.countries[focus];
  const rect = f ? f.home : [0.20, -1.10, 1.15, -0.45];
  const minSpan = 0.55;
  const spanX = Math.max((rect[2] - rect[0]) * 1.6, minSpan);
  const spanY = Math.max((rect[3] - rect[1]) * 1.6, minSpan * 0.5);
  const scale = Math.min(w / spanX, h / spanY);
  const anchor = f ? f.label : [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2];
  const cx = anchor[0] + (w * 0.20) / scale, cy = anchor[1] + (h * 0.02) / scale;
  return { x: cx - w / 2 / scale, y: cy - h / 2 / scale, w: w / scale, h: h / scale, scale, anchor };
}

export function renderSvg(map, focus, w, h, col) {
  const v = viewFor(map, focus, w, h);
  const vis = [v.x, v.y, v.x + v.w, v.y + v.h];
  const over = (b) => b[0] <= vis[2] && b[2] >= vis[0] && b[1] <= vis[3] && b[3] >= vis[1];
  let body = "";
  for (const c of map.list) {
    if (c.iso === focus || !over(c.bounds)) continue;
    body += `<path d="${c.d}"/>`;
  }
  const f = map.countries[focus];
  const lit = f && over(f.bounds) ? `<path d="${f.d}" fill="${col.hi}"/>` : "";
  return `<svg viewBox="${v.x} ${v.y} ${v.w} ${v.h}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">` +
    `<rect x="${v.x - 1}" y="${v.y - 1}" width="${v.w + 2}" height="${v.h + 2}" fill="${col.sea}"/>` +
    `<g fill="${col.land}" stroke="${col.border}" stroke-width="1.1" stroke-linejoin="round" vector-effect="non-scaling-stroke" style="vector-effect:non-scaling-stroke">` +
    body.replace(/<path /g, '<path vector-effect="non-scaling-stroke" ') + lit.replace("<path ", '<path vector-effect="non-scaling-stroke" ') + `</g></svg>`;
}

/** Position of a country's label inside a w×h card (pixels). */
export function labelPos(map, focus, w, h) {
  const v = viewFor(map, focus, w, h);
  return [(v.anchor[0] - v.x) * v.scale, (v.anchor[1] - v.y) * v.scale];
}
