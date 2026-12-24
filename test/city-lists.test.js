import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CITY_ALIASES, cityFromList, closeCities, findCities, validCity } from "../src/city/worldCities.js";
import { loadCity, sameCity, storedChoice } from "../src/city/useCityData.js";
import { albumRowFor } from "../src/album/album.js";
import { normalizeName } from "../src/cityBoard.js";

const read = (file) => JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url)));
const index = read("albums/index.json"), cities = read("cities.json");
const same = (a, b) => normalizeName(a) === normalizeName(b);
// The list a city opens, when it goes by the city's own name.
const listOf = (city) => { const row = albumRowFor(city, index); return row && same(row[1], city.name) ? row : null; };

test("every city with a list is found by the list's own name, exact names first, never twice", () => {
  // Only towns whose name starts like a list's can come before it or repeat it,
  // so the rest of the 70,000 are left out to keep this quick.
  const first = (name) => normalizeName(name).split(" ")[0], starts = new Set(index.map((row) => first(row[1]))), ids = new Set(index.map((row) => row[7]));
  const rows = cities.filter((row) => ids.has(String(row[0])) || starts.has(first(row[1])) || starts.has(first(row[2])));
  const wrong = [];
  for (const row of index) {
    const found = findCities([rows], index, row[1]), at = found.findIndex((city) => listOf(city) === row);
    if (at < 0) { wrong.push(`${row[0]} not found`); continue; }
    if (!found.slice(0, at).every((city) => listOf(city) && same(city.name, row[1]))) wrong.push(`${row[0]} is behind ${found[0].name}`);
    const opens = found.map((city) => listOf(city)?.[0] || city.id);
    if (new Set(opens).size < opens.length || new Set(found.map((city) => city.id)).size < found.length) wrong.push(`${row[0]} comes twice`);
    if (!validCity(found[at]) && found[at].nearby !== false) wrong.push(`${row[0]} cannot be opened`);
  }
  assert.deepEqual(wrong, []);
});

test("names the directory spells its own way, and a few other common ones", () => {
  const top = (query) => { const [city] = findCities([cities], index, query); return `${city.name}, ${city.detail.split(", ").at(-1)}`; };
  const expected = { Cologne: "Cologne, DE", Seville: "Seville, ES", Bruges: "Bruges, BE", Marrakech: "Marrakech, MA", Ghent: "Ghent, BE", Aarhus: "Aarhus, DK", "Quebec City": "Quebec City, CA", "San Cristobal de la Laguna": "San Cristóbal de La Laguna, ES", Köln: "Köln, DE", Paris: "Paris, FR",
    NYC: "New York City, US", LA: "Los Angeles, US", Bombay: "Mumbai, IN", Saigon: "Ho Chi Minh City, VN", Peking: "Beijing, CN" };
  for (const [query, city] of Object.entries(expected)) assert.equal(top(query), city, query);
  for (const [alias, name] of Object.entries(CITY_ALIASES)) assert.ok(same(findCities([cities], index, alias)[0].name, name) && listOf(findCities([cities], index, alias)[0]), alias);
  assert.equal(findCities([cities], index, "Pittsburgh")[0].id, "pittsburgh");
});

test("lists that share a town on record stay separate cities", () => {
  const row = (slug, name, id) => [slug, name, "Incheon", "KR", 37.4, 126.6, 20, id], rows = [row("incheon", "Incheon", "1"), row("songdo", "Songdo", "1"), row("seoul", "Seoul", "2"), row("banda", "Banda Neira", "")];
  assert.deepEqual(rows.map((r) => cityFromList(r, rows).id), ["list-incheon", "list-songdo", "geonames-2", "list-banda"]);
});

test("the chosen city is kept until its guide downloads, and only while it is the open one", (t) => {
  const values = new Map(), before = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null };
  t.after(() => { globalThis.localStorage = before; });
  const paris = findCities([cities], index, "Paris")[0];
  values.set("boredone.city", paris.id).set("boredone.city.choice", JSON.stringify(paris));
  assert.equal(storedChoice().name, "Paris");
  values.set("boredone.city", "columbus");
  assert.equal(storedChoice(), null);
  for (const broken of ["{", "null", JSON.stringify({ id: "columbus" })]) { values.set("boredone.city.choice", broken); assert.equal(storedChoice(), null); }
});

test("a city found before the directory is in is the same one after", () => {
  for (const name of ["Lisbon", "Cologne", "New York", "nyc", "Tokyo", "Pittsburgh", "Songdo", "Jekyll Island", "Put-in-Bay", "Porquerolles"]) {
    const [early] = findCities([null, null], index, name), [late] = findCities([cities, null], index, name);
    assert.deepEqual([early?.id, early?.name], [late.id, late.name], name);
  }
});

test("a list whose nearest town on record is another one never takes that town's id", async (t) => {
  const [jekyll] = findCities([null, null], index, "Jekyll Island"), [simons] = findCities([cities, null], index, "Saint Simons Island");
  assert.equal(jekyll.id, "list-jekyll-island");
  assert.notEqual(jekyll.id, simons.id);
  assert.ok(!sameCity(jekyll, simons));
  assert.ok(sameCity(findCities([cities], index, "Köln")[0], findCities([cities], index, "Cologne")[0]));
  const byId = new Map(cities.map((row) => [String(row[0]), row]));
  const wrong = index.filter((row) => byId.has(row[7]) && !row[8] && Math.abs(byId.get(row[7])[5] - row[4]) > 0.08);
  assert.deepEqual(wrong.map((row) => row[0]), []);
  // One kept under the other's id by an older version is downloaded afresh.
  const area = (center) => Response.json({ center, radius: 3000, fetchedAt: "2026-12-01T00:00:00Z", datasetVersion: "x", places: [{ id: `ofm-${center.lat}`, name: "A cafe", category: "cafe", ...center }] });
  const before = globalThis.fetch;
  globalThis.fetch = async (url) => { const at = new URL(url, "http://x").searchParams; return area({ lat: Number(at.get("lat")), lng: Number(at.get("lng")) }); };
  t.after(() => { globalThis.fetch = before; });
  await loadCity(simons.id, { city: { ...jekyll, id: simons.id } });
  assert.equal((await loadCity(simons.id, { city: simons })).pack.name, simons.name);
});

test("a small slip gets a suggestion, and letters in the middle of a name do not count when better is there", () => {
  const near = (query) => { assert.deepEqual(findCities([cities], index, query), [], query); return closeCities([cities], index, query).map((city) => city.name); };
  assert.deepEqual(near("Bozemen"), ["Bozeman"]);
  assert.equal(near("Mattera")[0], "Matera");
  assert.equal(near("Lisbno")[0], "Lisbon");
  assert.equal(near("San Fransisco")[0], "San Francisco");
  assert.deepEqual(near("Zzyxville"), []);
  const erie = findCities([cities], index, "Erie").map((city) => city.name);
  assert.ok(erie.includes("Fort Erie") && !erie.some((name) => /scierie|frameries|bougeries/i.test(name)), erie.join());
  assert.ok(findCities([cities], index, "ittsburg").length, "the middle still finds what nothing else does");
});
