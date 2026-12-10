// Builds lib/data/philippine-barangays.json (province → city/municipality → barangays) from the PSA PSGC snapshot the places file uses.
// Run: node scripts/build-barangays.mjs   (network needed; the app itself never fetches). See lib/data/README.md.
import { writeFile } from "node:fs/promises";

const BASE = "https://raw.githubusercontent.com/Tenasia/ph-psgc/2026-Q2/psgc";
const json = async (path) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(`${BASE}/${path}`);
    if (response.ok) return response.json();
    await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
  }
  throw new Error(`Could not fetch ${path}`);
};
const index = await json("index.json");
const areas = [];
for (const region of index.regions) {
  for (const province of region.provinces) areas.push({ key: province.name, code: province.code });
  for (const city of region.independent) areas.push({ key: region.name, code: city.code });
}
const out = {};
for (let i = 0; i < areas.length; i += 8) {
  await Promise.all(areas.slice(i, i + 8).map(async ({ key, code }) => {
    const area = await json(`areas/${code}.json`);
    out[key] ??= {};
    for (const city of area.cities) out[key][city.name] = (city.barangays ?? []).map(([, name]) => name).sort((a, b) => a.localeCompare(b, "en"));
  }));
}
const sorted = Object.fromEntries(Object.keys(out).sort().map((province) => [province, Object.fromEntries(Object.keys(out[province]).sort().map((city) => [city, out[province][city]]))]));
await writeFile(new URL("../lib/data/philippine-barangays.json", import.meta.url), `${JSON.stringify(sorted)}\n`);
console.log(`${Object.keys(sorted).length} provinces, ${Object.values(sorted).flatMap(Object.values).reduce((n, list) => n + list.length, 0)} barangays`);
