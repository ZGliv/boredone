import assert from "node:assert/strict";
import test from "node:test";

const kept = new Map();
let full = false;
globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { if (full) throw new Error("full"); kept.set(key, value); }, removeItem: (key) => kept.delete(key) };
const KEY = "boredone.place-looks.v1";
const { forgetLooks, lookOf, rememberLooks, townOf, yoursIn } = await import("../src/place/looks.js");

const lisbon = { id: "geonames-2267057", name: "Lisbon", detail: "Lisbon, PT", center: { lat: 38.725, lng: -9.15 }, radiusKm: 3 };
const index = [["lisbon", "Lisbon", "Lisbon", "PT", 38.7124, -9.1443, 50, "2267057"], ["pittsburgh", "Pittsburgh", "Pennsylvania", "US", 40.44, -80, 50, "5206379"]];
const record = (id, name, lat = 38.7139, lng = -9.1333) => ({ id, name, category: "landmark", lat, lng });
const save = (place) => ({ id: `s-${place.id}`, status: "saved", place });
const photo = { kind: "licensed", commons: "a/ab/C.jpg", card: "https://upload.wikimedia.org/c.jpg", credit: { author: "Ann" } };

test("a place keeps its photo, line and city once its city has been open", () => {
  const castle = { ...record("al:lisbon:Q1", "Castelo de São Jorge"), mapPhoto: photo, line: "Hilltop castle.", district: "Castelo" };
  const mine = save(record("al:lisbon:Q1", "Castelo de São Jorge")), other = save(record("x", "Somewhere", 1, 1));
  rememberLooks([mine, other, { id: "note", status: "saved", place: null }], lisbon, [castle]);
  const seen = lookOf(mine);
  assert.deepEqual([seen.mapPhoto, seen.line, seen.district, seen.city.name], [photo, "Hilltop castle.", "Castelo", "Lisbon"]);
  assert.equal(lookOf(other), other.place, "one that is not there is left as it is");
  assert.equal(lookOf({ place: null }), null);
  assert.equal(JSON.parse(kept.get(KEY)).length, 1);
  // Opened again before the photos are in: the photo stays.
  rememberLooks([mine], lisbon, [record("al:lisbon:Q1", "Castelo de São Jorge")]);
  assert.equal(lookOf(mine).mapPhoto.card, photo.card);
});

test("a save under an older id finds the place and remembers its id on the map", () => {
  const old = save(record("ofm-9", "Castelo de São Jorge"));
  rememberLooks([old], lisbon, [{ ...record("al:lisbon:Q1", "Castelo de São Jorge"), mapPhoto: photo }]);
  assert.deepEqual([lookOf(old).id, lookOf(old).at, lookOf(old).mapPhoto.card], ["ofm-9", "al:lisbon:Q1", photo.card]);
});

test("your places seen in a city stay in it while its own data is late, and only there", () => {
  const sight = { ...record("wd:Q9", "Aqueduct", 38.7267, -9.1666), mapPhoto: photo }, mine = [save(record("wd:Q9", "Aqueduct", 38.7267, -9.1666)), { ...save(record("wd:Q9", "Aqueduct", 38.7267, -9.1666)), id: "again", status: "done" }];
  rememberLooks(mine, lisbon, [sight]);
  const town = { ...lisbon, id: "list-lisbon", nearby: true };
  assert.deepEqual(yoursIn(mine, town, []).map((p) => [p.id, p.mapPhoto.card, p.city]), [["wd:Q9", photo.card, undefined]]);
  assert.deepEqual(yoursIn(mine, lisbon, [sight]), [], "not twice once it is in");
  assert.deepEqual(yoursIn(mine, { ...town, center: { lat: 40.44, lng: -80 } }, []), []);
  assert.deepEqual(yoursIn([save(record("ofm-other", "Elsewhere"))], lisbon, []), [], "one never seen here");
});

test("which city a place is in: its list's, the one it was seen in, else the nearest", () => {
  const known = { index, cities: [lisbon] };
  assert.deepEqual([townOf(save(record("al:lisbon:Q1", "Castelo")), known).key, townOf(save(record("ofm-9", "Castelo")), known).city.id], ["lisbon", lisbon.id]);
  const far = townOf(save(record("ofm-new", "Heinz Hall", 40.4427, -80.0021)), known);
  assert.deepEqual([far.key, far.name, far.city.id], ["pittsburgh", "Pittsburgh", "geonames-5206379"]);
  assert.equal(townOf(save({ id: "typed", name: "A bar" }), known), null);
});

test("the store has a limit, drops the oldest, goes when told to and survives a full device", () => {
  const many = Array.from({ length: 1510 }, (_, i) => record(`p${i}`, `Place ${i}`, 38 + i * 0.01));
  rememberLooks(many.map(save), lisbon, many);
  assert.equal(JSON.parse(kept.get(KEY)).length, 1500);
  assert.equal(lookOf(save(many[0])).city, undefined);
  assert.equal(lookOf(save(many[1509])).city.name, "Lisbon");
  forgetLooks();
  assert.equal(kept.has(KEY), false);
  assert.equal(lookOf(save(many[1509])).city, undefined);
  full = true;
  rememberLooks([save(many[3])], lisbon, many);
  assert.equal(lookOf(save(many[3])).city.name, "Lisbon");
  full = false;
});
