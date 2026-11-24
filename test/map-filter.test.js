import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND_FILTERS, NO_FILTER, countLine, filterCounts, filterPlaces, isFiltered, placesInView, searchPlaces, stateOf } from "../src/map/mapFilter.js";
import { boardFromPack, boardProgress } from "../src/cityBoard.js";

const place = (id, category, lat = 40.44, lng = -80, name = id) => ({ id, name, category, lat, lng });
const places = [
  place("bar1", "bar"), place("bar2", "pub"), place("food1", "restaurant"), place("food2", "bakery"),
  place("coffee1", "coffee_shop"), place("park1", "park"), place("odd", "attraction"),
];
const states = new Map([["bar1", "done"], ["food1", "saved"], ["coffee1", "planned"]]);

test("state of a place: done, on your pile (saved or planned), or not yet", () => {
  assert.equal(stateOf("done"), "done");
  assert.equal(stateOf("saved"), "pile");
  assert.equal(stateOf("planned"), "pile");
  assert.equal(stateOf(undefined), "todo");
});

test("no filter returns the very same array, so the map is not repainted", () => {
  assert.equal(filterPlaces(places, states, NO_FILTER), places);
  assert.equal(isFiltered(NO_FILTER), false);
  assert.equal(isFiltered({ kinds: ["drinks"], state: "all" }), true);
  assert.equal(isFiltered({ kinds: [], state: "done" }), true);
});

test("kinds filter by venue group, states by your state, and both together", () => {
  const ids = (filter) => filterPlaces(places, states, filter).map((p) => p.id);
  assert.deepEqual(ids({ kinds: ["drinks"], state: "all" }), ["bar1", "bar2"]);
  assert.deepEqual(ids({ kinds: ["drinks", "coffee"], state: "all" }), ["bar1", "bar2", "coffee1"]);
  assert.deepEqual(ids({ kinds: [], state: "done" }), ["bar1"]);
  assert.deepEqual(ids({ kinds: [], state: "pile" }), ["food1", "coffee1"]);
  assert.deepEqual(ids({ kinds: ["drinks"], state: "todo" }), ["bar2"]);
  assert.ok(!ids({ kinds: ["food", "drinks", "coffee", "outdoors"], state: "all" }).includes("odd"), "a place of no kind only shows unfiltered");
});

test("chip counts: kinds under the chosen state, states under the chosen kinds", () => {
  const all = filterCounts(places, states, NO_FILTER);
  assert.deepEqual(all.states, { all: 7, done: 1, pile: 2, todo: 4 });
  assert.equal(all.kinds.drinks, 2);
  assert.equal(all.kinds.food, 2);
  assert.equal(all.kinds.outdoors, 1);
  const pile = filterCounts(places, states, { kinds: [], state: "pile" });
  assert.equal(pile.kinds.food, 1);
  assert.equal(pile.kinds.drinks, 0);
  const bars = filterCounts(places, states, { kinds: ["drinks"], state: "all" });
  assert.deepEqual(bars.states, { all: 2, done: 1, pile: 0, todo: 1 });
  for (const kind of KIND_FILTERS) assert.ok(kind.label && kind.icon && kind.noun.length === 2, kind.id);
});

test("the count line: the Board's count unfiltered, what the filter leaves otherwise", () => {
  assert.equal(countLine({ shown: 1601, total: 1601, done: 0 }), "1,601 places");
  assert.equal(countLine({ shown: 1601, total: 1601, done: 2 }), "2 of 1,601 done");
  assert.equal(countLine({ shown: 1, total: 1, done: 0 }), "1 place");
  assert.equal(countLine({ shown: 231, total: 1601, done: 2, filter: { kinds: ["drinks"], state: "all" } }), "231 bars");
  assert.equal(countLine({ shown: 1, total: 1601, filter: { kinds: ["drinks"], state: "all" } }), "1 bar");
  assert.equal(countLine({ shown: 3, total: 1601, filter: { kinds: ["drinks"], state: "pile" } }), "3 bars on your pile");
  assert.equal(countLine({ shown: 400, total: 1601, filter: { kinds: ["drinks", "food"], state: "all" } }), "400 places");
  assert.equal(countLine({ shown: 12, total: 1601, filter: { kinds: [], state: "done" } }), "12 done");
  assert.equal(countLine({ shown: 1599, total: 1601, filter: { kinds: [], state: "todo" } }), "1,599 to go");
  assert.equal(countLine({ shown: 0, total: 1601, filter: { kinds: ["food"], state: "done" } }), "0 places to eat done");
});

test("unfiltered, the count line is the Board's own numbers for a real pack", () => {
  const pack = JSON.parse(readFileSync(new URL("../data/city-packs/pittsburgh.json", import.meta.url), "utf8"));
  const board = boardFromPack(pack);
  const progress = boardProgress(board, []);
  assert.equal(countLine({ shown: pack.places.length, total: progress.total, done: progress.done }), `${progress.total.toLocaleString("en-US")} places`);
  assert.equal(progress.total, pack.places.length, "the map and the board count the same places");
});

test("places in view: inside the bounds only, nearest the centre first, capped", () => {
  const grid = [];
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) grid.push(place(`p${i}-${j}`, "bar", 40 + i * 0.01, -80 + j * 0.01));
  const bounds = { west: -79.985, south: 40.015, east: -79.935, north: 40.065 };
  const view = placesInView(grid, bounds, { lat: 40.04, lng: -79.96 }, 10);
  assert.equal(view.total, 25);
  assert.equal(view.rows.length, 10);
  assert.equal(view.rows[0].id, "p4-4", "the place at the centre comes first");
  for (const row of view.rows) assert.ok(row.lat >= bounds.south && row.lat <= bounds.north && row.lng >= bounds.west && row.lng <= bounds.east);
  assert.deepEqual(placesInView(grid, null, null), { total: 0, rows: [] });
  // Across the antimeridian.
  const wrap = placesInView([place("east", "bar", 0, 179.9), place("west", "bar", 0, -179.9), place("far", "bar", 0, 0)], { west: 179, south: -1, east: -179, north: 1 }, { lat: 0, lng: 180 });
  assert.deepEqual(wrap.rows.map((p) => p.id).sort(), ["east", "west"]);
});

test("place search: name start, then word start, then anywhere; accents and case ignored", () => {
  const named = [place("a", "bar", 0, 0, "Café Primo"), place("b", "bar", 0, 0, "Primanti Bros."), place("c", "bar", 0, 0, "Caprice"), place("d", "bar", 0, 0, "Nothing")];
  assert.deepEqual(searchPlaces(named, "prim").map((p) => p.id), ["b", "a"]);
  assert.deepEqual(searchPlaces(named, "PRI").map((p) => p.id), ["b", "a", "c"]);
  assert.deepEqual(searchPlaces(named, "cafe").map((p) => p.id), ["a"]);
  assert.deepEqual(searchPlaces(named, "p"), [], "one letter matches nothing");
  assert.equal(searchPlaces(named, "pri", 1).length, 1);
});
