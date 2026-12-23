import assert from "node:assert/strict";
import test from "node:test";
import { morePlaces, sparePlaces } from "../src/album/album.js";
import { byKind, nearbyPlaces } from "../src/album/explore.js";
import { articleOf } from "../src/place/about.js";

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
