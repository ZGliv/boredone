// Turn guide candidates into finished city albums with one small Claude Haiku
// call per city. The model only chooses among numbered candidates and rewrites
// their descriptions; names, coordinates and links always come from the guide,
// so it cannot invent a place. Results are cached: a rerun pays for nothing.
//
//   node --env-file=.env.local scripts/albums/curate.mjs <work dir> sample "Pittsburgh" "Lisbon" ...
//   node --env-file=.env.local scripts/albums/curate.mjs <work dir> submit   (batch, half price)
//   node --env-file=.env.local scripts/albums/curate.mjs <work dir> collect  (when the batch has ended)
//   node scripts/albums/curate.mjs <work dir> write                          (-> public/albums/)
//
// <work dir> holds candidates.jsonl and coords.json (extract.py, locate.py),
// and wikipedia.jsonl (wikipedia.py) for big cities without a guide.
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { distanceM, normalizeName } from "../../src/cityBoard.js";
import { ALBUM_KINDS } from "../../src/album/kinds.js";

// The few HTML codes left in guide text.
const ENTITIES = { amp: "&", quot: "\"", nbsp: " ", ndash: "–", mdash: "—", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", auml: "ä", ouml: "ö", uuml: "ü" };

const [dir, mode, ...names] = process.argv.slice(2);
const MODEL = "claude-haiku-5-5", RADIUS_KM = 30, MAX_CANDIDATES = 320, MIN_ALBUM = 8;
const PICKS = join(dir, "picks.jsonl"), BATCHES = join(dir, "batches.json");
// Picks are candidate numbers, and new coordinates shift the numbers. A batch
// keeps the coordinates it was sent with until its results are in.
const COORDS = join(dir, "coords.json"), SENT = join(dir, "coords-sent.json");

const SYSTEM = `You choose the places for a city's sticker album: a finishable list a visitor or a local would be proud to complete. Someone goes to each place in person and takes a photo there.

You get numbered candidates from a travel guide. Choose only from them, by number.

Choose places that are:
- worth a trip: the icons everyone names first, then the spots locals love
- public and possible to visit today, on an ordinary day
- in or right next to the city

Leave out:
- skyscrapers, offices, courthouses, city halls and banks. A building counts only when people travel to see it (Empire State Building, Chrysler Building) or go inside to visit
- anything closed for good, demolished, or only a historical site with nothing left to see. If you know a place has shut down since the guide was written, leave it out
- teams, tournaments, festivals and yearly events. A stadium or ballpark counts only under its own name as a building
- hotels, tour companies, schools and courses, chains found in every city, strip clubs and brothels, day trips
- parts of one place: a temple and its gates, a park and its fountain, a palace and its museum are one pick, the main one. The same place under two names is one pick

Balance: about 60% sights, culture, outdoors and things to do, about 40% food and drink, when the candidates allow it. Spread the picks over the city. The candidates are in no useful order, so read them all before you choose.

For each pick give:
- i: its number
- k: its kind, by what a visitor goes there for
- s: how essential it is, 1 to 10. 10: the first thing anyone names about this city (at most 5 of these). 7: a local would insist on it. 4: fine if you are nearby
- t: why it is worth going, one plain sentence of at most 80 characters, using only facts in its description. No hype words, no "must-see", do not start with the place's name. Empty string if the description says nothing useful.

"album" is the list itself. "spares" are the next best, used when someone swaps a place out. Never pad: if fewer candidates are good enough, return fewer.`;

const pick = { type: "object", additionalProperties: false, required: ["i", "k", "s", "t"], properties: { i: { type: "integer" }, k: { type: "string", enum: ALBUM_KINDS }, s: { type: "integer" }, t: { type: "string" } } };
const SCHEMA = { type: "object", additionalProperties: false, required: ["album", "spares"], properties: { album: { type: "array", items: pick }, spares: { type: "array", items: pick } } };

const coordsFile = mode === "collect" ? SENT : COORDS;
const coords = existsSync(coordsFile) ? JSON.parse(readFileSync(coordsFile)) : {};
const cities = ["candidates.jsonl", "wikipedia.jsonl"].map((name) => join(dir, name)).filter(existsSync).flatMap((file) => readFileSync(file, "utf8").trim().split("\n")).map(JSON.parse).map(prepare).filter((c) => c.rows.length >= MIN_ALBUM);
const byTitle = new Map(cities.map((c) => [c.title, c]));

function prepare(city) {
  const rows = city.listings.map((r) => (r.lat === undefined && coords[r.q] ? { ...r, lat: coords[r.q][0], lng: coords[r.q][1] } : r))
    .filter((r) => r.lat !== undefined && distanceM(city, r) <= RADIUS_KM * 1000);
  // Too many for one call: keep the best documented, in guide order.
  const worth = (r) => (r.q ? 3 : 0) + (r.i ? 2 : 0) + Math.min(r.d.length, 300) / 100;
  const keep = rows.length > MAX_CANDIDATES ? new Set([...rows].sort((a, b) => worth(b) - worth(a)).slice(0, MAX_CANDIDATES)) : null;
  return { ...city, rows: keep ? rows.filter((r) => keep.has(r)) : rows };
}
const sizeFor = (city) => (city.rows.length >= 70 ? 50 : city.rows.length >= 26 ? 20 : 10);

const ARTICLES = `

These candidates are encyclopedia articles, not a travel guide. Many are areas, rivers, sports clubs, offices or infrastructure that nobody visits: leave all of those out. There may be no food or drink; then fill the list with sights only. A list of 8 real places is better than 20 doubtful ones.`;
function request(city) {
  const size = sizeFor(city);
  const list = city.rows.map((r, i) => `${i}. [${r.k}] ${r.n}${r.d ? `: ${r.d.slice(0, 180)}` : ""}`).join("\n");
  return {
    model: MODEL, max_tokens: 40000, system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: `City: ${city.title.replace(/ \(\d+\)$/, "")} (${city.in.slice(0, 4).join(", ")})\nAlbum size: up to ${size}. Spares: up to ${Math.round(size * 0.3)}.${city.source ? ARTICLES : ""}\n\nCandidates:\n${list}` }],
  };
}
function record(title, message) {
  if (message.stop_reason !== "end_turn") return `${title}: stopped with ${message.stop_reason}`;
  try {
    const value = JSON.parse(message.content.find((b) => b.type === "text").text);
    // Rows are stored by name and point, so a newer dump cannot shift them.
    const rows = byTitle.get(title).rows;
    const full = (list) => list.filter((p) => rows[p.i]).map((p) => ({ ...rows[p.i], k: p.k, s: p.s, t: p.t.trim().slice(0, 110) })).sort((a, b) => b.s - a.s);
    appendFileSync(PICKS, JSON.stringify({ title, size: sizeFor(byTitle.get(title)), album: full(value.album), spares: full(value.spares), usage: [message.usage.input_tokens, message.usage.output_tokens] }) + "\n");
  } catch (error) { return `${title}: ${error.message}`; }
  return "";
}
const readPicks = () => new Map(existsSync(PICKS) ? readFileSync(PICKS, "utf8").trim().split("\n").filter(Boolean).map((l) => { const p = JSON.parse(l); return [p.title, p]; }) : []);
const cost = (picks, rate = 1) => picks.reduce((sum, p) => sum + p.usage[0] * 0.1 + p.usage[1] * 0.5, 0) / 1e6 * rate;

if (mode === "sample") {
  const client = new Anthropic(), queue = names.filter((n) => { if (byTitle.has(n)) return true; console.log(`no candidates: ${n}`); return false; });
  const ran = new Set(queue);
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) { const title = queue.shift(), problem = record(title, await client.messages.stream(request(byTitle.get(title))).finalMessage()); if (problem) console.log(problem); }
  }));
  const done = [...readPicks().values()].filter((p) => ran.has(p.title));
  console.log(`${done.length} cities, $${cost(done).toFixed(4)}, ${done.map((p) => p.usage.join("/")).join(" ")}`);
} else if (mode === "submit") {
  const client = new Anthropic(), have = readPicks(), todo = cities.filter((c) => !have.has(c.title));
  if (existsSync(BATCHES)) throw Error("A batch is already out. Run collect first.");
  const requests = todo.map((city, n) => ({ custom_id: `c${n}`, params: request(city) }));
  const ids = Object.fromEntries(todo.map((city, n) => [`c${n}`, city.title]));
  writeFileSync(SENT, JSON.stringify(coords));
  const batch = await client.messages.batches.create({ requests });
  writeFileSync(BATCHES, JSON.stringify({ id: batch.id, ids }));
  console.log(`${batch.id}: ${requests.length} cities`);
} else if (mode === "collect") {
  const client = new Anthropic(), { id, ids } = JSON.parse(readFileSync(BATCHES)), batch = await client.messages.batches.retrieve(id);
  console.log(batch.processing_status, JSON.stringify(batch.request_counts));
  if (batch.processing_status === "ended") {
    let failed = 0;
    for await (const { custom_id, result } of await client.messages.batches.results(id)) {
      const problem = result.type === "succeeded" ? record(ids[custom_id], result.message) : `${ids[custom_id]}: ${result.type}`;
      if (problem) { failed++; if (failed <= 20) console.log(problem); }
    }
    rmSync(BATCHES);
    const picks = [...readPicks().values()];
    console.log(`${picks.length} cities picked, ${failed} failed, about $${cost(picks, 0.5).toFixed(2)} at batch price`);
  }
} else if (mode === "write") write();
else throw Error("Say sample, submit, collect or write.");

// Same place listed twice ("Primanti Brothers" / "Primanti Bros."): one stamp.
function dedupe(rows, taken = []) {
  const out = [];
  for (const row of rows) {
    const name = normalizeName(row.n), words = name.split(" ").slice(0, 2).join(" ");
    const twin = [...taken, ...out].some((o) => { const m = distanceM(o, row), other = normalizeName(o.n); return other === name || (m < 150 && (other.startsWith(words) || name.startsWith(other.split(" ").slice(0, 2).join(" ")))); });
    if (!twin) out.push(row);
  }
  return out;
}
function write() {
  const out = new URL("../../public/albums/", import.meta.url).pathname;
  // Cities first, then the app's directory of smaller towns.
  const directory = ["cities", "towns"].flatMap((name) => JSON.parse(readFileSync(new URL(`../../public/${name}.json`, import.meta.url))));
  const near = new Map();
  for (const row of directory) { const key = `${Math.round(row[5])},${Math.round(row[6])}`; if (!near.has(key)) near.set(key, []); near.get(key).push(row); }
  const place = (city, name) => {
    const around = [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => near.get(`${Math.round(city.lat) + a},${Math.round(city.lng) + b}`) || []))
      .map((row) => ({ row, km: distanceM(city, { lat: row[5], lng: row[6] }) / 1000 })).filter((r) => r.km < 60);
    const same = around.filter((r) => [r.row[1], r.row[2]].some((n) => normalizeName(n) === normalizeName(name))).sort((a, b) => b.row[7] - a.row[7])[0];
    return (same || around.sort((a, b) => a.km - b.km)[0])?.row || null;
  };
  const plain = (text) => text.replace(/&shy;/g, "").replace(/&([a-z]+);/gi, (code, name) => ENTITIES[name] || code);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const index = [], used = new Set();
  let small = 0;
  for (const p of [...readPicks().values()].sort((a, b) => a.title.localeCompare(b.title))) {
    const city = byTitle.get(p.title);
    if (!city) continue;
    const album = dedupe(p.album.map((r) => r)).slice(0, p.size), spares = dedupe(p.spares, album);
    // A list that falls just short of its level is topped up from the spares.
    while (album.length < p.size && spares.length) album.push(spares.shift());
    if (album.length < MIN_ALBUM) { small++; continue; }
    const name = p.title.replace(/\s*\([^)]*\)$/, ""), spot = (city.spot && directory.find((row) => row[0] === city.spot)) || place(city, name);
    let id = normalizeName(p.title.replace(/[()]/g, " ")).replace(/ /g, "-") || `city-${city.rev}`;
    while (used.has(id)) id += "-2";
    used.add(id);
    const keys = new Set();
    const stamp = (r) => {
      let key = r.q || normalizeName(r.n).replace(/ /g, "-").slice(0, 48) || `p${Math.round(r.lat * 1e4)}x${Math.round(r.lng * 1e4)}`;
      while (keys.has(key)) key += "-2";
      keys.add(key);
      return { i: key, // An article is titled "Oyster Bay, Tanzania"; the stamp says "Oyster Bay".
        n: (r.w ? plain(r.n).replace(/, [^,]+$/, "") : plain(r.n)).replace(/\s*\((?:sic|closed)\)/gi, ""), k: r.k, s: r.s, t: r.t ? plain(r.t) : undefined, lat: Number(r.lat.toFixed(5)), lng: Number(r.lng.toFixed(5)), a: r.a ? plain(r.a) : undefined, u: r.u, w: r.w };
    };
    const head = { id, name, region: spot?.[3] || city.in[0] || "", country: spot?.[4] || "", lat: Number(city.lat.toFixed(4)), lng: Number(city.lng.toFixed(4)) };
    writeFileSync(join(out, `${id}.json`), JSON.stringify({ ...head, ...(city.source ? { source: city.source } : { guide: p.title }), places: album.map(stamp), spares: spares.map(stamp) }));
    index.push([id, name, head.region, head.country, head.lat, head.lng, album.length, spot?.[0] || "", ...(spot && distanceM(city, { lat: spot[5], lng: spot[6] }) > 8000 ? [1] : [])]);
  }
  writeFileSync(join(out, "index.json"), JSON.stringify(index));
  console.log(`${index.length} albums, ${small} too small, ${index.reduce((n, r) => n + r[6], 0)} stamps`);
}
