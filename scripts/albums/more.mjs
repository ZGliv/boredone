#!/usr/bin/env node
// The places beyond a city's list: museums, parks, churches, castles and other
// sights near it that Wikidata knows and Wikimedia Commons has a free photo of.
// No AI. Also gives a listed place without a photo the one its Wikidata entry
// has, or the entry of that name at the same spot, or one from its Commons
// category.
//   node scripts/albums/more.mjs fetch [city id ...]   Wikidata, kept in a cache
//   node scripts/albums/more.mjs listed                photos for places on the lists
//   node scripts/albums/more.mjs files                 licences from Commons
//   node scripts/albums/more.mjs write [city id ...]   -> public/albums/more/
// fetch, listed and files carry on where a stopped run left off.
//   public/albums/more/<id>.json: [[Wikidata id, name, kind, lat, lng, [photo path, author, licence], English Wikipedia title or ""], ...]
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { distanceM, normalizeName } from "../../src/cityBoard.js";
import { fileInfo, request, wait } from "./commons.mjs";

const DIR = new URL("../../public/albums/", import.meta.url), OUT = new URL("more/", DIR), CACHE = new URL("../../node_modules/.cache/", import.meta.url);
const FOUND = new URL("more-places.jsonl", CACHE), CLASSES = new URL("more-classes.json", CACHE), FILES = new URL("place-photos.json", CACHE), LISTED = new URL("listed-photos.json", CACHE);
const [mode, ...named] = process.argv.slice(2);
const index = JSON.parse(readFileSync(new URL("index.json", DIR))), rows = named.length ? index.filter((r) => named.includes(r[0])) : index;

// kind: [least number of Wikipedias that write about one, how many a city gets at most, Wikidata classes (with everything under them)].
// First match wins, so the particular comes before the general.
const KINDS = {
  zoo: [1, 6, "Q43501 Q2281788"], museum: [1, 40, "Q33506"], gallery: [1, 10, "Q1007870"], castle: [1, 15, "Q23413 Q57831 Q751876"], palace: [1, 12, "Q16560"],
  theatre: [1, 15, "Q24354 Q153562"], music_venue: [1, 8, "Q1060829 Q8719053"], worship: [1, 15, "Q1370598 Q44613"], historic_house: [1, 12, "Q1802963 Q2087181"],
  garden: [1, 12, "Q1107656 Q167346"], nature_reserve: [1, 8, "Q179049"], park: [1, 30, "Q22698"], viewpoint: [1, 8, "Q6017969"], beach: [1, 10, "Q40080"], waterfall: [1, 6, "Q34038"], cave: [1, 5, "Q35509"],
  lighthouse: [1, 5, "Q39715"], ruins: [1, 12, "Q109607 Q839954"], market: [1, 8, "Q37654 Q330284"], amusement_park: [1, 5, "Q194195"], sports_venue: [2, 8, "Q483110 Q641226"], library: [6, 2, "Q7075"],
  square: [2, 12, "Q174782"], fountain: [2, 6, "Q483453"], monument: [1, 15, "Q4989906 Q179700 Q82117"], cemetery: [2, 5, "Q39614"], bridge: [4, 4, "Q12280"], tower: [6, 3, "Q12518 Q11303"],
  brewery: [1, 6, "Q131734"], winery: [1, 6, "Q156362"], pub: [1, 10, "Q212198"], bar: [1, 6, "Q187456"], cafe: [1, 8, "Q30022"], restaurant: [1, 12, "Q11707"],
};
// Gone, or a kind of thing nobody visits, whatever else it is filed under.
const NEVER = "Q19860854 Q15893266 Q3914 Q16917 Q55488 Q2175765 Q928830 Q921099 Q11691";
// Offices: only the ones the world knows.
const OFFICE = "Q1021645", KNOWN = 15;
// An abbey or a castle "ended" centuries ago and is still there to see.
const OUTLIVES = new Set(["castle", "palace", "worship", "ruins", "historic_house", "monument"]);
const reach = (count) => (count >= 50 ? 12 : count >= 19 ? 9 : 6), most = (count) => (count >= 50 ? 150 : count >= 19 ? 70 : 30);

async function sparql(query) {
  for (let attempt = 0; attempt < 7; attempt++) {
    let pause = 4 * 2 ** attempt;
    try {
      const r = await fetch("https://query.wikidata.org/sparql", { method: "POST", headers: { "User-Agent": "city-album-builder/0.1", Accept: "application/sparql-results+json" }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(65000) });
      if (r.ok) return (await r.json()).results.bindings;
      pause = Math.max(pause, Number(r.headers.get("retry-after")) || 0);
      await r.body?.cancel();
    } catch { /* Slow or cut off: again after the pause. */ }
    await wait(pause * 1000);
  }
  return null;
}
const id = (value) => value.split("/").pop();

async function classes() {
  if (existsSync(CLASSES)) return JSON.parse(readFileSync(CLASSES));
  const under = {};
  for (const [kind, roots] of [...Object.entries(KINDS).map(([k, v]) => [k, v[2]]), ["never", NEVER], ["office", OFFICE]]) {
    const found = await sparql(`SELECT DISTINCT ?k WHERE { VALUES ?r { ${roots.split(" ").map((q) => `wd:${q}`).join(" ")} } ?k wdt:P279* ?r }`);
    if (!found) throw new Error(`No classes for ${kind}`);
    under[kind] = found.map((b) => id(b.k.value));
  }
  writeFileSync(CLASSES, JSON.stringify(under));
  return under;
}

const readFound = () => new Map(existsSync(FOUND) ? readFileSync(FOUND, "utf8").trim().split("\n").filter(Boolean).map((line) => { const { id, items } = JSON.parse(line); return [id, items]; }) : []);
async function fetchAll() {
  await classes();
  const have = readFound(), queue = rows.filter((r) => !have.has(r[0])), total = queue.length, started = Date.now();
  let done = 0, failed = 0;
  // Two at a time: the service allows five.
  await Promise.all([0, 1].map(async () => {
    for (let row; (row = queue.shift());) {
      const found = await sparql(`SELECT ?i ?l ?c ?p ?n ?e ?a (GROUP_CONCAT(DISTINCT ?t; separator=" ") AS ?ts) WHERE {
        SERVICE wikibase:around { ?i wdt:P625 ?c . bd:serviceParam wikibase:center "Point(${row[5]} ${row[4]})"^^geo:wktLiteral ; wikibase:radius "${reach(row[6])}" . }
        ?i wdt:P18 ?p ; wikibase:sitelinks ?n ; wdt:P31 ?t ; rdfs:label ?l . FILTER(LANG(?l) = "en") ${row[6] >= 19 ? "FILTER(?n > 0)" : ""}
        OPTIONAL { ?i wdt:P576|wdt:P3999 ?e } OPTIONAL { ?a schema:about ?i ; schema:isPartOf <https://en.wikipedia.org/> }
      } GROUP BY ?i ?l ?c ?p ?n ?e ?a LIMIT 4000`);
      if (!found) { failed++; continue; }
      const items = new Map();
      for (const b of found) {
        const at = /Point\((\S+) (\S+)\)/.exec(b.c.value);
        if (!at || items.has(id(b.i.value))) continue;
        items.set(id(b.i.value), { q: id(b.i.value), n: b.l.value, lat: Number(Number(at[2]).toFixed(5)), lng: Number(Number(at[1]).toFixed(5)), s: Number(b.n.value), t: b.ts.value.split(" ").map(id), f: decodeURIComponent(b.p.value.split("/Special:FilePath/")[1]).replace(/_/g, " "), ...(b.e && { e: 1 }), ...(b.a && { w: decodeURIComponent(b.a.value.split("/wiki/")[1]).replace(/_/g, " ") }) });
      }
      appendFileSync(FOUND, `${JSON.stringify({ id: row[0], items: [...items.values()] })}\n`);
      if (++done % 100 === 0) console.log("cities", done, "of", total, `${Math.round((Date.now() - started) / 1000)}s`);
    }
  }));
  console.log(`cities ${done} fetched, ${failed} not answered`);
}

// Every place this city could show, the best known of each kind first, and the photos its list lacks.
function choose(row, album, items, under) {
  const listed = [...album.places, ...album.spares], ids = new Set(listed.map((p) => p.i)), near = (a, b, m) => Math.abs(a.lat - b.lat) < 0.01 && distanceM(a, b) < m;
  const names = listed.map((p) => ({ p, name: normalizeName(p.n) }));
  const same = (item) => { const name = normalizeName(item.n); return names.find((o) => (o.name === name || (Math.min(o.name.length, name.length) > 8 && (o.name.includes(name) || name.includes(o.name)))) && near(o.p, item, 600))?.p; };
  const photos = new Map(), picked = [], count = {}, taken = new Set();
  for (const item of [...items].sort((a, b) => b.s - a.s || a.q.localeCompare(b.q))) {
    const twin = ids.has(item.q) ? listed.find((p) => p.i === item.q) : same(item);
    if (twin) { if (!photos.has(twin.i)) photos.set(twin.i, item.f); continue; }
    const kind = item.t.some((t) => under.never.has(t)) ? "" : Object.keys(KINDS).find((k) => item.t.some((t) => under[k].has(t)));
    if (item.s < KNOWN && item.t.some((t) => under.office.has(t))) continue;
    if (!kind || item.s < KINDS[kind][0] || (item.e && !OUTLIVES.has(kind)) || /^Q\d+$/.test(item.n)) continue;
    const name = normalizeName(item.n);
    if (taken.has(name) || (count[kind] || 0) >= KINDS[kind][1]) continue;
    taken.add(name); count[kind] = (count[kind] || 0) + 1;
    picked.push({ ...item, kind, turn: count[kind] / KINDS[kind][1] });
  }
  // A few of every kind before many of one: each kind spreads over the whole.
  return { photos, picked: picked.sort((a, b) => a.turn - b.turn || b.s - a.s) };
}
const loadClasses = async () => Object.fromEntries(Object.entries(await classes()).map(([kind, list]) => [kind, new Set(list)]));
const readAlbum = (id) => JSON.parse(readFileSync(new URL(`${id}.json`, DIR)));

// Q id -> the photo file its entry names, or one from its Commons category.
const readListed = () => (existsSync(LISTED) ? JSON.parse(readFileSync(LISTED)) : {});
const NOT_A_VIEW = /\b(map|plan|logo|sign|plaque|portrait|poster|ticket|menu|coat of arms|seal|diagram|drawing|floor|stamp|flag|before|demolition|construction|fire)\b/i;
async function listed() {
  const known = readListed(), ids = new Set();
  for (const row of rows) { const album = readAlbum(row[0]); for (const p of [...album.places, ...album.spares]) if (!p.p && /^Q\d+$/.test(p.i) && !known[p.i]) ids.add(p.i); }
  const all = [...ids], save = () => writeFileSync(LISTED, JSON.stringify(known));
  for (let i = 0; i < all.length; i += 400) {
    const part = all.slice(i, i + 400);
    const found = await sparql(`SELECT ?i ?c ?p WHERE { VALUES ?i { ${part.map((q) => `wd:${q}`).join(" ")} } OPTIONAL { ?i wdt:P373 ?c } OPTIONAL { ?i wdt:P18|wdt:P8592|wdt:P4291|wdt:P3451|wdt:P5775 ?p } }`);
    if (!found) continue;
    for (const b of found) { const entry = known[id(b.i.value)] ||= {}; if (b.p) entry.f ||= decodeURIComponent(b.p.value.split("/Special:FilePath/")[1]).replace(/_/g, " "); if (b.c) entry.c ||= b.c.value; }
  }
  save();
  const left = Object.values(known).filter((entry) => entry.c && !entry.f && !entry.asked);
  console.log(`${Object.values(known).filter((e) => e.f).length} with a photo, ${left.length} categories to look in`);
  for (const [i, entry] of left.entries()) {
    const answer = await request(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", generator: "categorymembers", gcmtitle: `Category:${entry.c}`, gcmtype: "file", gcmlimit: "50", prop: "imageinfo", iiprop: "size" })}`, { tries: 3 }).catch(() => null);
    if (answer) {
      const name = normalizeName(entry.c.replace(/\(.*/, ""));
      // A wide photo named for the place, before any other photo of it.
      const score = (page) => { const { width = 0, height = 1 } = page.imageinfo?.[0] || {}, title = page.title.slice(5); return (normalizeName(title).includes(name) ? 4 : 0) + (width > height ? 2 : 0) + (width >= 1200 ? 1 : 0); };
      const best = Object.values(answer.query?.pages || {}).filter((page) => /\.jpe?g$/i.test(page.title) && !NOT_A_VIEW.test(page.title) && (page.imageinfo?.[0]?.width || 0) >= 640).sort((a, b) => score(b) - score(a) || a.title.localeCompare(b.title))[0];
      if (best && score(best) >= 4) entry.f = best.title.slice(5);
      entry.asked = 1;
    }
    if (i % 50 === 49) { save(); console.log("categories", i + 1); }
    await wait(1200);
  }
  save();
  console.log(`${Object.values(known).filter((e) => e.f).length} listed places have a photo to check`);
}

async function files() {
  const under = await loadClasses(), found = readFound(), own = readListed(), cache = existsSync(FILES) ? JSON.parse(readFileSync(FILES)) : { image: {}, file: {} }, names = new Set(Object.values(own).map((e) => e.f).filter(Boolean));
  // The lists' own first, then the best known of every city, then the rest, so
  // a run stopped early has done the most good. Commons allows about 12 a minute.
  const turns = [[], [], []];
  for (const row of rows) {
    if (!found.has(row[0])) continue;
    const { photos, picked } = choose(row, readAlbum(row[0]), found.get(row[0]), under);
    for (const name of photos.values()) names.add(name);
    picked.slice(0, most(row[6]) * 1.25).forEach((p, i) => turns[i < 12 ? 0 : i < 40 ? 1 : 2].push(p.f));
  }
  const left = () => Math.ceil([...names].filter((n) => !(n in cache.file)).length / 50);
  console.log("requests: lists", left());
  for (const turn of turns) { for (const name of turn) names.add(name); console.log("and then", left()); }
  await fileInfo([...names], cache, () => writeFileSync(FILES, JSON.stringify(cache)));
}

async function write() {
  const under = await loadClasses(), found = readFound(), own = readListed(), cache = JSON.parse(readFileSync(FILES));
  mkdirSync(OUT, { recursive: true });
  let places = 0, given = 0, cities = 0;
  for (const row of rows) {
    const album = readAlbum(row[0]), { photos, picked } = choose(row, album, found.get(row[0]) || [], under);
    let changed = false;
    for (const place of [...album.places, ...album.spares]) { const photo = !place.p && (cache.file[own[place.i]?.f] || cache.file[photos.get(place.i)]); if (photo) { place.p = photo; given++; changed = true; } }
    if (changed) writeFileSync(new URL(`${row[0]}.json`, DIR), JSON.stringify(album));
    const more = picked.filter((p) => cache.file[p.f]).slice(0, most(row[6])).map((p) => [p.q, p.n, p.kind, p.lat, p.lng, cache.file[p.f], p.w || ""]);
    if (more.length) { writeFileSync(new URL(`${row[0]}.json`, OUT), JSON.stringify(more)); places += more.length; cities++; }
  }
  console.log(`${places} more places in ${cities} cities, ${given} listed places got a photo; ${readdirSync(OUT).length} files`);
}
await ({ fetch: fetchAll, listed, files, write }[mode] || (() => { throw new Error("Say fetch, listed, files or write."); }))();
