import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND_FILTERS, NO_FILTER, filterCounts, filterPlaces, isFiltered, searchPlaces, showing, stateOf } from "../src/map/mapFilter.js";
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
  for (const kind of KIND_FILTERS) assert.ok(kind.label && kind.noun.length === 2, kind.id);
});

test("the line under the city's name says how many places are on the map, and which", () => {
  assert.equal(showing(1601), "1,601 places");
  assert.equal(showing(1), "1 place");
  assert.equal(showing(231, { kinds: ["drinks"], state: "all" }), "231 bars");
  assert.equal(showing(1, { kinds: ["drinks"], state: "all" }), "1 bar");
  assert.equal(showing(3, { kinds: ["drinks"], state: "pile" }), "3 bars, saved");
  assert.equal(showing(400, { kinds: ["drinks", "food"], state: "all" }), "400 places");
  assert.equal(showing(12, { kinds: [], state: "done" }), "12 places, been");
});

test("place search: name start, then word start, then anywhere; accents and case ignored", () => {
  const named = [place("a", "bar", 0, 0, "Café Primo"), place("b", "bar", 0, 0, "Primanti Bros."), place("c", "bar", 0, 0, "Caprice"), place("d", "bar", 0, 0, "Nothing")];
  assert.deepEqual(searchPlaces(named, "prim").map((p) => p.id), ["b", "a"]);
  assert.deepEqual(searchPlaces(named, "PRI").map((p) => p.id), ["b", "a", "c"]);
  assert.deepEqual(searchPlaces(named, "cafe").map((p) => p.id), ["a"]);
  assert.deepEqual(searchPlaces(named, "p"), [], "one letter matches nothing");
  assert.equal(searchPlaces(named, "pri", 1).length, 1);
});
