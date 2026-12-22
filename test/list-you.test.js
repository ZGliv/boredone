import test from "node:test";
import assert from "node:assert/strict";
import { cityOfVisit, openVisits, visitedCities } from "../src/album/cities.js";
import { cityMaps, cityView, fitList, projector } from "../src/album/mapView.js";
import { stampVisits, albumPlaces } from "../src/album/album.js";
import { districts } from "../src/album/districts.js";

const town = (id, name, lat, lng) => ({ id, name, center: { lat, lng }, w: 120, up: 50, down: 34 });
const PITTSBURGH = town("p", "Pittsburgh", 40.44, -79.98), CLEVELAND = town("c", "Cleveland", 41.5, -81.69), LISBON = town("l", "Lisbon", 38.71, -9.14), PORTO = town("o", "Porto", 41.15, -8.61);
const box = { w: 390, h: 330 };

test("a point goes to its pixel and back", () => {
  const { toPixel, toPlace } = projector({ center: { lat: 40, lng: -80 }, zoom: 11 }, box);
  assert.deepEqual(toPixel({ lat: 40, lng: -80 }), { x: 195, y: 165 });
  const back = toPlace(toPixel({ lat: 40.05, lng: -80.1 }));
  assert.ok(Math.abs(back.lat - 40.05) < 1e-9 && Math.abs(back.lng + 80.1) < 1e-9);
});

test("a list's map keeps the middle of the list on it, below the words on top", () => {
  const places = Array.from({ length: 20 }, (_, i) => ({ lat: 40.44 + (i % 5) * 0.004, lng: -80 + (i % 4) * 0.004 })), far = { lat: 41.4, lng: -80 };
  const view = fitList([...places, far], box, { top: 80, share: 0.75 }), { toPixel } = projector(view, box);
  const seen = places.filter((p) => { const at = toPixel(p); return at.x >= 0 && at.x <= box.w && at.y >= 80 && at.y <= box.h; });
  assert.ok(seen.length >= 15, `${seen.length} on the map`);
  assert.ok(toPixel(far).y < 0);
});

test("cities share a map only while every one of them can be read on it", () => {
  const names = (maps) => maps.map((g) => g.map((c) => c.name).sort().join("+")).sort();
  assert.deepEqual(names(cityMaps([PITTSBURGH, CLEVELAND], () => box)), ["Cleveland+Pittsburgh"]);
  assert.deepEqual(names(cityMaps([PITTSBURGH, LISBON, CLEVELAND, PORTO], () => box)), ["Cleveland+Pittsburgh", "Lisbon+Porto"]);
  assert.deepEqual(cityMaps([], () => box), []);
  const view = cityView([PITTSBURGH, CLEVELAND], box, { w: 96, h: 66 }), { toPixel } = projector(view, box);
  for (const c of [PITTSBURGH, CLEVELAND]) { const at = toPixel(c.center); assert.ok(at.x - 60 >= 0 && at.x + 60 <= box.w && at.y - 50 >= 0 && at.y + 34 <= box.h, c.name); }
  // Two cities on the same spot cannot be told apart at any distance.
  assert.equal(cityMaps([PITTSBURGH, { ...PITTSBURGH, id: "q" }], () => box).length, 2);
});

const time = "2026-12-01T12:00:00.000Z";
const visit = (id, place) => ({ id, place, status: "visited", visitDate: "2026-12-01", rating: 5, photos: [], createdAt: time, updatedAt: time });
const stamp = (i, lat, lng) => ({ i: `p${i}`, n: `Place ${i} of ${lat}`, k: "museum", lat, lng });
const file = (id, lat, lng) => ({ id, guide: id, places: [stamp(1, lat, lng), stamp(2, lat + 0.01, lng), stamp(3, lat + 0.02, lng)], spares: [] });
const INDEX = [["here", "Here", "", "US", 40, -80, 3, "1"], ["there", "There", "", "US", 42, -84, 3, "2"], ["suburb", "Suburb", "", "US", 42.02, -84, 3, "3"]];

test("visits are counted in the city they were in, and off-list places are counted plainly", () => {
  const here = file("here", 40, -80), there = file("there", 42, -84), stamps = albumPlaces(here);
  const done = [visit("a", stamps[0]), visit("b", albumPlaces(there)[2]), visit("c", { id: "x", name: "Diner", category: "restaurant", lat: 44, lng: -90 })];
  const cities = [{ id: "geonames-9", name: "Small Town", center: { lat: 44.01, lng: -90 } }];
  const album = { id: "here", name: "Here", stamps, visits: stampVisits(stamps, done), center: { lat: 40, lng: -80 }, index: INDEX, swaps: {} };
  const open = openVisits(album, done);
  assert.deepEqual([...open], ["a"]);
  // On There's list, though Suburb's centre is closer.
  assert.equal(cityOfVisit(done[1], INDEX, cities).id, "there");
  const where = new Map(done.map((o) => [o.id, open.has(o.id) ? null : cityOfVisit(o, INDEX, cities)]));
  const rows = (lists) => visitedCities({ album, done, where, lists, outings: done }).map((t) => [t.name, t.count, t.places.length]);
  assert.deepEqual(rows(new Map([["there", there]])), [["Here", "1 of 3", 1], ["There", "1 of 3", 1], ["Small Town", "1 place", 1]]);
  // Offline the other city is still there, without a total it cannot know.
  assert.deepEqual(rows(new Map([["there", null]]))[1], ["There", "1 place", 1]);
});

test("Japanese block numbers do not split a district", () => {
  const places = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, number: i + 1, set: "eat", district: `Roppongi ${1 + (i % 6)}`, lat: 35.66, lng: 139.73 }));
  assert.deepEqual(districts(places, places[0]).map((p) => p.name), ["Roppongi"]);
});
