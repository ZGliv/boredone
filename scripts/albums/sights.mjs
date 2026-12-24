// Lists for well-known towns that no written guide in our source covers:
//   node scripts/albums/sights.mjs           towns in sights.json without a list
//   node scripts/albums/districts.mjs <id>   then their districts
// sights.json names each town and its places, in the order they stand on the
// list: [Wikidata id, kind, name, photo when the entry's own won't do], or in
// the photo's place { photo, at, title } when the entry's point or its English
// article is wrong too. They were picked and read by a person from the sights
// Wikidata knows near the town, most widely known first, at most six of a kind.
// The rest comes from Wikidata and Commons. A place without a free photo is
// left out, and so is a town with fewer than eight places.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cityFiles } from "./cities.mjs";
import { fileInfo, request, wait } from "./commons.mjs";

const LEAST = 8, CACHE = new URL("../../node_modules/.cache/place-photos.json", import.meta.url);
const towns = JSON.parse(readFileSync(new URL("sights.json", import.meta.url))), store = await cityFiles();
const index = JSON.parse(store.read("index.json")), listed = new Set(index.map((row) => row[0])), wanted = towns.filter((town) => !listed.has(town.id));
const entries = new Map(), cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE)) : { image: {}, file: {} };
const ids = [...new Set(wanted.flatMap((town) => town.places.map(([q]) => q)))];
for (let i = 0; i < ids.length; i += 50) {
  const { entities } = await request(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: "json", action: "wbgetentities", props: "claims|sitelinks", ids: ids.slice(i, i + 50).join("|") })}`);
  for (const [q, { claims, sitelinks }] of Object.entries(entities)) {
    const value = (p) => (claims?.[p]?.find((c) => c.rank === "preferred") || claims?.[p]?.[0])?.mainsnak.datavalue?.value;
    entries.set(q, { at: value("P625"), photo: value("P18"), title: sitelinks?.enwiki?.title, known: Object.keys(sitelinks || {}).filter((site) => site.endsWith("wiki") && !/^(commons|species|meta|source)/.test(site)).length });
  }
  await wait(500);
}
const own = ([, , , own]) => (typeof own === "string" ? { photo: own } : own || {});
const photoOf = (row) => own(row).photo || entries.get(row[0])?.photo;
await fileInfo(wanted.flatMap((town) => town.places.map(photoOf)), cache, () => writeFileSync(CACHE, JSON.stringify(cache)));
let kept = 0;
for (const { places, geonames, ...town } of wanted) {
  const stamps = places.map((row) => {
    const [i, k, n] = row, entry = entries.get(i) || {}, { known } = entry, { at = entry.at && [entry.at.latitude, entry.at.longitude], title = entry.title } = own(row), p = cache.file[photoOf(row)];
    return at && p ? { i, n, k, s: known >= 15 ? 9 : known >= 8 ? 8 : known >= 4 ? 7 : 6, lat: Number(at[0].toFixed(5)), lng: Number(at[1].toFixed(5)), ...(title && { w: title }), p } : null;
  }).filter(Boolean);
  if (stamps.length < LEAST) { console.log(`${town.id}: only ${stamps.length}, no list`); continue; }
  // From nine down as the list goes on, never more than its fame says, and
  // never less than what stands below it.
  stamps[0].s = 9;
  stamps.forEach((stamp, i) => { stamp.s = Math.max(4, Math.min(stamp.s, 9 - Math.floor(i / 2))); });
  for (let i = stamps.length - 2; i >= 0; i--) stamps[i].s = Math.max(stamps[i].s, stamps[i + 1].s);
  store.keep(`${town.id}.json`, JSON.stringify({ ...town, source: "wikidata", places: stamps, spares: [] }));
  const after = index.findIndex((row) => row[0] > town.id && /^[a-z]/.test(row[0]));
  index.splice(after < 0 ? index.length : after, 0, [town.id, town.name, town.region, town.country, town.lat, town.lng, stamps.length, geonames]);
  kept++;
}
store.keep("index.json", JSON.stringify(index));
console.log(`${kept} new lists`);
