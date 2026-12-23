#!/usr/bin/env node
// Adds each listed place's district (h) to its city's file, read from the map's
// own tiles.
//   node scripts/albums/districts.mjs [--again] [city id ...]    all cities when none is named
// Files already done are skipped, so a stopped run resumes; --again redoes them.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { distanceM } from "../../src/cityBoard.js";
import { acrossWater, districtsIn, readTile, riversIn, tileOf } from "./tiles.js";

const DIR = new URL("../../public/albums/", import.meta.url), WORKERS = 6;
const { tiles: [template] } = await (await fetch("https://tiles.openfreemap.org/planet")).json();
// Where the nearest district name is the wrong one.
const BY_HAND = { "pittsburgh/Q7208170": "Gateway", "pittsburgh/Q5471847": "Gateway", "pittsburgh/Q7604301": "South Shore" };
const cache = new Map();
let asked = 0;
function getTile(at) {
  const key = `${at.z}/${at.x}/${at.y}`;
  if (!cache.has(key)) cache.set(key, (async () => {
    const url = template.replace("{z}", at.z).replace("{x}", at.x).replace("{y}", at.y);
    for (let attempt = 0; ; attempt++) {
      try {
        asked++;
        const response = await fetch(url, { headers: { "User-Agent": "city-album-builder/0.1" }, signal: AbortSignal.timeout(30000) });
        if (response.status === 204 || response.status === 404) return null;
        if (response.ok) { const body = await response.arrayBuffer(); return body.byteLength ? readTile(body) : null; }
        await new Promise((r) => setTimeout(r, (Number(response.headers.get("retry-after")) || 2 ** attempt) * 1000));
      } catch { await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt)); }
      if (attempt === 5) throw new Error(`No tile ${key}`);
    }
  })());
  return cache.get(key);
}
async function run(id) {
  const file = new URL(`${id}.json`, DIR), album = JSON.parse(readFileSync(file));
  const all = [...album.places, ...album.spares];
  if (!again && all.some((p) => "h" in p)) return null;
  const labels = new Map(), rivers = [], seen = new Set();
  const add = async (place) => { const at = tileOf(place), tile = await getTile(at); if (!tile) return; for (const d of districtsIn(tile, at)) labels.set(`${d.name}@${d.lat.toFixed(3)}`, d); if (!seen.has(`${at.x}/${at.y}`)) { seen.add(`${at.x}/${at.y}`); rivers.push(...riversIn(tile, at)); } };
  await Promise.all(all.map(add));
  for (const place of all) {
    delete place.h;
    const near = [...labels.values()].map((d) => ({ d, m: distanceM(place, d) * (d.kind === "neighbourhood" ? 1.25 : 1) })).filter(({ m }) => m < 1600).sort((a, b) => a.m - b.m).find(({ d }) => !acrossWater(place, d, rivers));
    if (near) place.h = near.d.name;
    if (BY_HAND[`${id}/${place.i}`]) place.h = BY_HAND[`${id}/${place.i}`];
  }
  writeFileSync(file, JSON.stringify(album));
  return { places: all.length, named: all.filter((p) => p.h).length };
}
const again = process.argv.includes("--again"), cities = process.argv.slice(2).filter((a) => a !== "--again");
const ids = cities.length ? cities : readdirSync(DIR).filter((f) => f !== "index.json").map((f) => f.slice(0, -5));
let next = 0, places = 0, named = 0; const started = Date.now();
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < ids.length) {
    const n = next++, id = ids[n];
    try { const r = await run(id); if (r) { places += r.places; named += r.named; } } catch (error) { console.log(id, error.message); }
    if (cache.size > 400) for (const key of [...cache.keys()].slice(0, 200)) cache.delete(key);
    if (n % 200 === 0 || ids.length < 20) console.log(`${n + 1}/${ids.length} places ${places} named ${named} tiles ${asked} ${Math.round((Date.now() - started) / 1000)}s`);
  }
}));
console.log(`done: places ${places} named ${named} tiles ${asked}`);
