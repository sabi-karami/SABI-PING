// Parses the public free-config feeds with the app's own parser and writes outbounds for config validation.
import { writeFileSync } from "node:fs";
import { parseLinks } from "../ui/js/links.js";
const feeds = [
  "https://raw.githubusercontent.com/mhammaddawudi/freeport/configs/alive.txt",
  "https://raw.githubusercontent.com/patterniha/Free-Configs/main/configs.txt",
];
let all = [];
for (const u of feeds) {
  try { const r = parseLinks(await (await fetch(u)).text()); console.log(u, "->", r.length); all.push(...r); } catch (e) { console.log(u, e.message); }
}
// Mix protocols/transports so the validation covers every shape we generate.
const byShape = new Map();
for (const s of all) {
  const st = s.outbound.streamSettings || {};
  const k = `${s.proto}/${st.network || "-"}/${st.security || "-"}`;
  if (!byShape.has(k)) byShape.set(k, []);
  byShape.get(k).push(s);
}
console.log("shapes:", [...byShape.keys()].join(" "));
const pick = [];
for (let i = 0; pick.length < 120 && i < 200; i++) for (const arr of byShape.values()) if (arr[i] && pick.length < 120) pick.push(arr[i]);
writeFileSync(process.argv[2], JSON.stringify(pick.map((s) => s.outbound)));
console.log("wrote", pick.length, "outbounds");
