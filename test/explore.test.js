import assert from "node:assert/strict";
import test from "node:test";
import { morePlaces, sparePlaces } from "../src/album/album.js";
import { mergePlaces, visitedBeyond } from "../src/album/album.js";
import { byKind, nearbyPlaces } from "../src/album/explore.js";
import { kindGroup } from "../src/map/mapFilter.js";
import { articleOf, tidy } from "../src/place/about.js";

const at = (id, name, category, lat, extra = {}) => ({ id, name, category, lat, lng: -80, ...extra });
const photo = { card: "x" };

test("everything goes by kind: the list first, photos next, chains last", () => {
  const places = [
    at("c1", "Burger Barn", "restaurant", 40, { mapPhoto: photo }), at("c2", "Burger Barn", "restaurant", 40.1), at("c3", "Burger Barn", "restaurant", 40.2),
    at("far", "Zeta Grill", "restaurant", 40.3, { mapPhoto: photo }), at("plain", "Alpha Diner", "restaurant", 40.01), at("mine", "Old Tavern", "restaurant", 40.5),
    at("church", "St. Paul", "worship", 40),
  ];
  const groups = byKind(places, new Set(["mine"]), { lat: 40, lng: -80 });
  assert.deepEqual(groups.map((g) => [g.id, g.places.map((p) => p.id)]), [["sights", ["church"]], ["food", ["mine", "far", "plain", "c1", "c2", "c3"]]]);
});

test("nearby is close, never the place itself or a chain, and a photo is worth a walk", () => {
  const here = at("here", "Museum", "museum", 40);
  const places = [here, at("close", "Close Cafe", "cafe", 40.001), at("seen", "Seen Park", "park", 40.008, { mapPhoto: photo }), at("away", "Away", "park", 40.1),
    ...[1, 2, 3].map((n) => at(`k${n}`, "Kwik Coffee", "cafe", 40.0001 * 1))];
  assert.deepEqual(nearbyPlaces(here, places).map((row) => row.place.id), ["seen", "close"]);
  assert.deepEqual(nearbyPlaces({ id: "x" }, places), []);
});

test("sights beyond a list are ordinary places with a credited photo", () => {
  const [place] = morePlaces([["Q1", "Old Tower", "tower", 40, -80, ["a/ab/T.jpg", "Ann", "CC BY-SA 4.0"], "Old Tower (City)"]]);
  assert.equal(place.id, "wd:Q1");
  assert.equal(place.mapPhoto.credit.author, "Ann");
  assert.deepEqual(morePlaces(undefined), []);
  assert.deepEqual(articleOf(place), { title: "Old Tower (City)" });
});

test("a list's spares are places of the city until they are put in", () => {
  const stamp = (i) => ({ i, n: i, k: "park", lat: 40, lng: -80 }), album = { id: "x", guide: "X", places: [stamp("a")], spares: [stamp("b")] };
  assert.deepEqual(sparePlaces(album).map((p) => p.id), ["al:x:b"]);
  assert.deepEqual(sparePlaces(album, { a: "b" }).map((p) => p.id), ["al:x:a"]);
  assert.deepEqual(sparePlaces(null), []);
});

test("an article is looked up only where the place's own entry is known", () => {
  assert.deepEqual(articleOf({ id: "al:pittsburgh:Q751172" }), { q: "Q751172" });
  assert.equal(articleOf({ id: "al:pittsburgh:tessaros" }), null);
  assert.deepEqual(articleOf({ id: "al:x:a", source: "Wikipedia", sourceUrl: "https://en.wikipedia.org/wiki/Old_Tower" }), { title: "Old_Tower" });
});

test("a place on the list shows nearby though its name is on many doors", () => {
  const at = (id, name, lng) => ({ id, name, category: "restaurant", lat: 40, lng, mapPhoto: { card: "x" } });
  const places = [at("here", "Here", -80), at("al:1", "Primanti Bros", -80.001), at("b", "Primanti Bros", -80.002), at("c", "Primanti Bros", -80.003)];
  assert.deepEqual(nearbyPlaces(places[0], places).map((row) => row.place.id), []);
  assert.deepEqual(nearbyPlaces(places[0], places, { listed: new Set(["al:1"]) }).map((row) => row.place.id), ["al:1"]);
});

test("a visit to another branch counts once, for the place on the list", () => {
  const listed = { id: "al:x:1", name: "Primanti Brothers", category: "restaurant", set: "eat", lat: 40.45, lng: -79.98 };
  const branch = { id: "ofm-1", name: "Primanti Brothers", category: "restaurant", lat: 40.44, lng: -79.9 }, park = { id: "wd:Q1", name: "Frick Park", category: "park", lat: 40.43, lng: -79.9 };
  const been = (place) => ({ id: `o-${place.id}`, status: "visited", visitDate: "2026-12-01", createdAt: "2026-12-01T10:00:00Z", place });
  assert.equal(visitedBeyond([listed], [listed, branch, park], [been(branch)]), 0);
  assert.equal(visitedBeyond([listed], [listed, branch, park], [been(branch), been(park), been(listed)]), 1);
});

test("one place under two languages' names is one place", () => {
  const list = [{ id: "al:tokyo:Q1", name: "Tokyo National Museum", category: "museum", lat: 35.7188, lng: 139.7765, mapPhoto: { site: "https://x.example/a.jpg" } }];
  const guide = [{ id: "ofm-2", name: "東京国立博物館", alias: "Tokyo National Museum", category: "museum", lat: 35.7189, lng: 139.7764, mapPhoto: { card: "looked-over" } }];
  const merged = mergePlaces(list, guide);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, "Tokyo National Museum");
  assert.equal(merged[0].mapPhoto.card, "looked-over", "the guide's own photo stands before a website's");
});

test("a historic house is among the sights on both halves of the list", () => {
  assert.equal(kindGroup("historic_house"), "sights");
  assert.equal(kindGroup("museum"), "culture");
  assert.equal(kindGroup("cafe"), "coffee");
});

test("a name taken out of an article leaves no gap", () => {
  assert.equal(tidy("Tokyo Tower , also known as Japan Radio Tower ( ), is a tower ."), "Tokyo Tower, also known as Japan Radio Tower, is a tower.");
});
