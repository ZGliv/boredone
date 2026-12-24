// Puts the sights people go for on the lists that lacked them:
//   node scripts/albums/famous.mjs
// famous.json says which, and every one in it was read by a person: sights
// some twenty Wikipedias write about, within 7 km of the city, or further for
// the one a town exists for. add: places from Wikidata, by city. promote:
// spares that belong on the list. fix: fields put right on a listed place
// (null takes one off), "also" being other ids that count as the same place.
// A full list makes room by moving its lowest scored places to the spares,
// those without a photo first. Run again, it changes nothing.
import { readFileSync } from "node:fs";
import { cityFiles } from "./cities.mjs";

const FULL = 50, SAFE = 8, ORDER = ["i", "n", "k", "s", "t", "lat", "lng", "a", "u", "w", "h", "also", "p", "v"];
const famous = JSON.parse(readFileSync(new URL("famous.json", import.meta.url))), store = await cityFiles();
const index = JSON.parse(store.read("index.json")), cities = new Set(Object.values(famous).flatMap(Object.keys));
const set = (place, fields) => {
  const next = { ...place, ...fields };
  for (const key of Object.keys(place)) delete place[key];
  for (const key of ORDER) if (next[key] != null) place[key] = next[key];
};
let added = 0, moved = 0;
for (const id of cities) {
  const album = JSON.parse(store.read(`${id}.json`)), { places, spares } = album, fresh = new Set();
  const enter = (place, first) => {
    const at = first ? 0 : places.findIndex((p) => p.s < place.s);
    places.splice(at < 0 ? places.length : at, 0, place); fresh.add(place.i); added++;
  };
  const fromSpares = (key) => { const at = spares.findIndex((p) => p.i === key); return at < 0 ? null : spares.splice(at, 1)[0]; };
  for (const { top, ...fields } of famous.add[id] || []) {
    const listed = places.find((p) => p.i === fields.i);
    if (listed) { set(listed, fields); fresh.add(listed.i); continue; }
    const place = fromSpares(fields.i) || {};
    set(place, fields); enter(place, top);
  }
  for (const key of famous.promote[id] || []) {
    if (places.some((p) => p.i === key)) { fresh.add(key); continue; }
    const place = fromSpares(key);
    if (!place) throw new Error(`${id}: no spare ${key}`);
    set(place, { s: Math.max(place.s, 9) }); enter(place);
  }
  for (const [key, fields] of Object.entries(famous.fix[id] || {})) {
    const place = [...places, ...spares].find((p) => p.i === key);
    if (!place) throw new Error(`${id}: no place ${key}`);
    set(place, fields);
    if (places.includes(place) && fields.s != null) { places.splice(places.indexOf(place), 1); const at = places.findIndex((p) => p.s < place.s); places.splice(at < 0 ? places.length : at, 0, place); }
  }
  while (places.length > FULL) {
    const can = places.filter((p) => p.s < SAFE && !fresh.has(p.i)), bare = can.filter((p) => !p.p && !p.v), from = bare.length ? bare : can;
    if (!from.length) throw new Error(`${id}: nothing can make room`);
    const out = from.reduce((low, p) => (p.s <= low.s ? p : low));
    places.splice(places.indexOf(out), 1); spares.unshift(out); moved++;
    console.log(`${id}: ${out.n} (${out.s}${out.p || out.v ? "" : ", no photo"}) makes room`);
  }
  store.keep(`${id}.json`, JSON.stringify(album));
  index.find((row) => row[0] === id)[6] = places.length;
  // What the list has now is no longer one of "everything else".
  const more = store.read(`more/${id}.json`), mine = new Set(places.flatMap((p) => [p.i, ...(p.also || [])]));
  if (more) store.keep(`more/${id}.json`, JSON.stringify(JSON.parse(more).filter((row) => !mine.has(row[0]))));
}
store.keep("index.json", JSON.stringify(index));
console.log(`${added} put on ${cities.size} lists, ${moved} made room`);
