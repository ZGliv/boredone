#!/usr/bin/env node
// Adds each listed place's photo (p) to its city's file: the picture its own
// Wikidata entry names, when Wikimedia Commons says it is free to use.
// Building outlines (o), which the app no longer draws, are taken out.
//   p: [path on upload.wikimedia.org/wikipedia/commons/, author, licence]
//   node scripts/albums/photos.mjs [--dry] [city id ...]    all cities when none is named
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { each, fileInfo, request } from "./commons.mjs";

const DIR = new URL("../../public/albums/", import.meta.url), CACHE = new URL("../../node_modules/.cache/place-photos.json", import.meta.url);
const named = process.argv.slice(2).filter((a) => !a.startsWith("--")), dry = process.argv.includes("--dry");
const files = (named.length ? named : readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5))).map((id) => new URL(`${id}.json`, DIR));
const albums = files.map((file) => ({ file, album: JSON.parse(readFileSync(file)) }));
const all = albums.flatMap(({ album }) => [...album.places, ...album.spares]);
const ids = [...new Set(all.map((p) => p.i).filter((i) => /^Q\d+$/.test(i)))];
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE)) : { image: {}, file: {} };
// Wikidata's own bulk service answers for hundreds of places at a time.
const save = () => writeFileSync(CACHE, JSON.stringify(cache));
await each(ids.filter((id) => !(id in cache.image)), 400, async (group) => {
  const query = `SELECT ?i ?p { VALUES ?i { ${group.map((id) => `wd:${id}`).join(" ")} } ?i wdt:P18 ?p }`;
  const { results } = await request("https://query.wikidata.org/sparql", { method: "POST", body: new URLSearchParams({ query }), headers: { Accept: "application/sparql-results+json" } });
  for (const id of group) cache.image[id] = "";
  for (const { i, p } of results.bindings) { const id = i.value.split("/").pop(); cache.image[id] ||= decodeURIComponent(p.value.split("/Special:FilePath/")[1]).replace(/_/g, " "); }
}, "entries", save);
await fileInfo(ids.map((id) => cache.image[id]), cache, save);
let given = 0;
for (const { file, album } of albums) {
  for (const place of [...album.places, ...album.spares]) { const photo = cache.file[cache.image[place.i]]; delete place.o; if (photo) place.p = photo; if (place.p) given++; }
  if (!dry) writeFileSync(file, JSON.stringify(album));
}
const top = albums.map(({ album }) => album.places.slice(0, 5).filter((p) => p.p).length);
console.log(`places ${all.length}, with an entry ${ids.length}, photos ${given}; cities with one in the first five: ${top.filter(Boolean).length} of ${albums.length}, with none at all: ${albums.filter(({ album }) => !album.places.some((p) => p.p)).length}`);
