#!/usr/bin/env node
// Adds each listed place's photo (p) to its city's file: the picture its own
// Wikidata entry names, when Wikimedia Commons says it is free to use.
// Building outlines (o), which the app no longer draws, are taken out.
//   p: [path on upload.wikimedia.org/wikipedia/commons/, author, licence]
//   node scripts/albums/photos.mjs [--dry] [city id ...]    all cities when none is named
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const DIR = new URL("../../public/albums/", import.meta.url), CACHE = new URL("../../node_modules/.cache/place-photos.json", import.meta.url);
const named = process.argv.slice(2).filter((a) => !a.startsWith("--")), dry = process.argv.includes("--dry");
const files = (named.length ? named : readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5))).map((id) => new URL(`${id}.json`, DIR));
const albums = files.map((file) => ({ file, album: JSON.parse(readFileSync(file)) }));
const all = albums.flatMap(({ album }) => [...album.places, ...album.spares]);
const ids = [...new Set(all.map((p) => p.i).filter((i) => /^Q\d+$/.test(i)))];
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE)) : { image: {}, file: {} };
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

const ask = (host, params) => request(`https://${host}/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...params })}`);
async function request(url, { headers, ...options } = {}) {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const response = await fetch(url, { ...options, headers: { "User-Agent": "city-album-builder/0.1", ...headers }, signal: AbortSignal.timeout(60000) });
      const body = response.ok ? await response.json() : null;
      if (body && !body.error) return body;
      await new Promise((r) => setTimeout(r, (Number(response.headers.get("retry-after")) || 5 * 2 ** attempt) * 1000));
    } catch { await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt)); }
  }
  throw new Error(`No answer from ${new URL(url).host}`);
}
// One at a time, unhurried, as Wikimedia asks; saved as it goes, so a stopped
// run carries on.
async function each(jobs, run, label) {
  let done = 0;
  for (const job of jobs) {
    await run(job);
    if (++done % 20 === 0) { console.log(label, done, "of", jobs.length); writeFileSync(CACHE, JSON.stringify(cache)); }
    await new Promise((r) => setTimeout(r, 700));
  }
  writeFileSync(CACHE, JSON.stringify(cache));
}
// Wikidata's own bulk service answers for hundreds of places at a time.
await each(chunks(ids.filter((id) => !(id in cache.image)), 400), async (group) => {
  const query = `SELECT ?i ?p { VALUES ?i { ${group.map((id) => `wd:${id}`).join(" ")} } ?i wdt:P18 ?p }`;
  const { results } = await request("https://query.wikidata.org/sparql", { method: "POST", body: new URLSearchParams({ query }), headers: { Accept: "application/sparql-results+json" } });
  for (const id of group) cache.image[id] = "";
  for (const { i, p } of results.bindings) { const id = i.value.split("/").pop(); cache.image[id] ||= decodeURIComponent(p.value.split("/Special:FilePath/")[1]).replace(/_/g, " "); }
}, "entries");
const plain = (html = "") => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&(nbsp|#160);/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
// The author's name out of what Commons wraps round it; "" when nobody is named.
const WRAPPED = [
  /^No machine-readable author provided\. (.+?)(?:~\w+)? assumed/i, /^[\s.]*(?:The )?original uploader was (.+?) at /i,
  /^(?:This )?(?:photo|photograph|image|picture|illustration|file)(?: or media)? (?:was )?(?:taken|made|created)(?: or created)? by (.+?) ?(?:\.(?: |$)|$)/i,
  /^Please attribute as:? ["“]([^"”]+)/i, /^https?:\/\/www\.flickr\.com\/(?:people|photos)\/([^/]+)\/?$/i,
];
const NOBODY = /^((own work|see above|self|anonymous|author unknown|unknown( author)?)[ .]*)+$|^(I would appreciate|feel free)\b/i;
function credit(html) {
  const text = plain(html), name = (WRAPPED.map((form) => form.exec(text)?.[1]).find(Boolean) || text).trim();
  if (NOBODY.test(name)) return "";
  return name.length > 80 ? `${name.slice(0, 79).replace(/\s+\S*$/, "")}…` : name;
}
const names = [...new Set(ids.map((id) => cache.image[id]).filter((n) => n && /\.(jpe?g|png)$/i.test(n)))];
await each(chunks(names.filter((n) => !(n in cache.file)), 50), async (group) => {
  const { query } = await ask("commons.wikimedia.org", { action: "query", prop: "imageinfo", iiprop: "url|size|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|Attribution|Credit", titles: group.map((n) => `File:${n}`).join("|") });
  const from = new Map((query.normalized || []).map((r) => [r.to, r.from]));
  for (const n of group) cache.file[n] = null;
  for (const page of query.pages || []) {
    const info = page.imageinfo?.[0], title = (from.get(page.title) || page.title).replace(/^File:/, "");
    if (!info) continue;
    const meta = info.extmetadata || {}, licence = plain(meta.LicenseShortName?.value), author = credit(meta.Attribution?.value) || credit(meta.Artist?.value);
    const path = info.url.split("?")[0].split("/wikipedia/commons/")[1], shape = info.width / info.height;
    const free = /^(CC BY(-SA)?( \d\.\d)?( [a-z]{2,3})?|CC0|Public domain)$/i.test(licence);
    if (path && free && info.width >= 640 && shape > 0.45 && shape < 3.2 && (author || !/^CC BY/i.test(licence))) cache.file[title] = [path, author, licence];
  }
}, "files");
let given = 0;
for (const { file, album } of albums) {
  for (const place of [...album.places, ...album.spares]) { const photo = cache.file[cache.image[place.i]]; delete place.p; delete place.o; if (photo) { place.p = photo; given++; } }
  if (!dry) writeFileSync(file, JSON.stringify(album));
}
const top = albums.map(({ album }) => album.places.slice(0, 5).filter((p) => p.p).length);
console.log(`places ${all.length}, with an entry ${ids.length}, photos ${given}; cities with one in the first five: ${top.filter(Boolean).length} of ${albums.length}, with none at all: ${albums.filter(({ album }) => !album.places.some((p) => p.p)).length}`);
