import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND_FILTERS, NO_FILTER, filterCounts, filterPlaces, findPlaces, isFiltered, searchPlaces, showing, stateOf } from "../src/map/mapFilter.js";
import { ALBUM_KINDS } from "../src/album/kinds.js";
import { VENUE_KINDS } from "../src/venues.js";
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

test("place search: name start, then word start, else anywhere; accents and case ignored", () => {
  const named = [place("a", "bar", 0, 0, "Café Primo"), place("b", "bar", 0, 0, "Primanti Bros."), place("c", "bar", 0, 0, "Caprice"), place("d", "bar", 0, 0, "Nothing")];
  assert.deepEqual(searchPlaces(named, "prim").map((p) => p.id), ["b", "a"]);
  assert.deepEqual(searchPlaces(named, "PRI").map((p) => p.id), ["b", "a", "c"], "Caprice has it only in the middle, so it comes last");
  assert.deepEqual(searchPlaces(named, "apri").map((p) => p.id), ["c"]);
  assert.deepEqual(searchPlaces(named, "cafe").map((p) => p.id), ["a"]);
  assert.deepEqual(searchPlaces(named, "p"), [], "one letter matches nothing");
  assert.equal(searchPlaces(named, "pri", 1).length, 1);
});

test("place search also reads the kind, the part of town and the line, names first", () => {
  const spot = (id, category, name, extra) => ({ ...place(id, category, 38.7, -9.1, name), ...extra });
  const lisbon = [
    spot("view", "viewpoint", "Miradouro da Graça", { district: "Graça" }), spot("hill", "viewpoint", "Portas do Sol", { district: "Alfama", line: "View over the river." }),
    spot("fish", "restaurant", "Ramiro", { line: "Seafood by the kilo." }), spot("noodle", "restaurant", "Ramen-ya"), spot("bowl", "restaurant", "Koppu", { line: "Good, cheap ramen." }),
    spot("sweet", "cafe", "Alfama Doce"), spot("mercy", "worship", "Sé"), spot("inn", "bar", "O'Gilins"), spot("mid", "restaurant", "Sacramento"),
  ];
  const ids = (query, options) => findPlaces(lisbon, query, options).map((hit) => hit.place.id), by = (query) => findPlaces(lisbon, query).map((hit) => hit.by);
  assert.deepEqual(ids("seafood"), ["fish"]);
  assert.deepEqual(by("seafood"), ["line"]);
  assert.deepEqual(ids("viewpoint", { listed: new Set(["hill"]) }), ["hill", "view"]);
  assert.deepEqual(ids("Viewpoints").sort(), ["hill", "view"], "one or many");
  assert.deepEqual(ids("alfama"), ["sweet", "hill"]);
  assert.deepEqual(by("alfama"), ["name", "area"]);
  assert.deepEqual(ids("ramen"), ["noodle", "bowl", "mid"], "Sacramento has it too, last");
  assert.deepEqual(ids("viewpoint alfama"), ["hill"], "every word counts");
  assert.deepEqual(ids("sacra"), ["mid"]);
  assert.deepEqual(ids("cra"), ["mid"], "the middle of a name when there is nothing better");
  assert.deepEqual(ids("church"), ["mercy"]);
  assert.deepEqual(ids("temple"), [], "a church in Lisbon is no temple");
  assert.deepEqual(ids("pub"), ["inn"]);
  assert.deepEqual(by("vi"), [], "two letters only look at names");
  assert.deepEqual(ids("izakaya"), []);
  // Joined words, and words after an apostrophe.
  const abroad = [spot("herz", "worship", "Herz Jesu Kirche"), spot("frau", "worship", "Frauenkirche"), spot("store", "worship", "Storkyrkan"), spot("orsay", "museum", "Musée d'Orsay"), spot("line", "cafe", "Café Campana", { line: "Behind the clock at the Orsay." }), spot("naples", "restaurant", "L’Antica Pizzeria da Michele")];
  const away = (query) => findPlaces(abroad, query).map((hit) => hit.place.id);
  assert.deepEqual(away("kirche"), ["herz", "frau"]);
  assert.deepEqual(away("kyrka"), ["store"]);
  assert.deepEqual(away("orsay"), ["orsay", "line"]);
  for (const typed of ["musee d'orsay", "musee orsay", "d’Orsay"]) assert.equal(away(typed)[0], "orsay", typed);
  for (const typed of ["antica", "l'antica", "antica pizzeria"]) assert.deepEqual(away(typed), ["naples"], typed);
  const parks = [spot("a", "park", "公園"), spot("b", "park", "和田公園")];
  assert.deepEqual(findPlaces(parks, "公園").map((hit) => hit.place.id), ["a", "b"]);
});

test("a kind asked for by its own word leads; the words people use for other kinds find them", () => {
  const spot = (id, category, name, extra) => ({ ...place(id, category, 40.4, -80, name), ...extra });
  const town = [spot("house", "restaurant", "The Park House"), spot("hurst", "restaurant", "Parkhurst Dining"), spot("pnc", "sports_venue", "PNC Park"), spot("frick", "park", "Frick Park"), spot("green", "park", "Mellon Green"),
    spot("row", "cinema", "Row House"), spot("set", "restaurant", "Joe's", { line: "Seen in a movie." }), spot("white", "books", "White Whale"), spot("joe", "cafe", "Joe & Co")];
  const ids = (query) => findPlaces(town, query, { listed: new Set(["pnc", "frick"]) }).map((hit) => hit.place.id);
  for (const typed of ["park", "Parks"]) assert.deepEqual(ids(typed).slice(0, 4), ["frick", "pnc", "green", "house"], typed);
  assert.deepEqual(ids("park h"), ["house"], "more of a name is a name again");
  assert.deepEqual(ids("parkh"), ["hurst"]);
  for (const typed of ["movies", "movie theater", "movie theaters", "movie theatre", "films", "cinema"]) assert.equal(ids(typed)[0], "row", typed);
  assert.deepEqual(ids("movie"), ["row", "set"], "a kind before a mention");
  for (const typed of ["bookstore", "bookstores", "book store", "bookshop", "book shop"]) assert.deepEqual(ids(typed), ["white"], typed);
  assert.deepEqual(ids("coffee shops"), ["joe"]);
  const cafes = [spot("chain", "coffee_shop", "Starbucks"), spot("ours", "cafe", "La Prima", { mapPhoto: {} })];
  for (const typed of ["cafe", "coffee shop"]) assert.deepEqual(findPlaces(cafes, typed).map((hit) => hit.place.id), ["ours", "chain"], typed);
  const animals = [spot("aviary", "zoo", "National Aviary", { mapPhoto: {} }), spot("zoo", "zoo", "Pittsburgh Zoo and PPG Aquarium")];
  assert.deepEqual(findPlaces(animals, "zoo", { listed: new Set(["aviary", "zoo"]) }).map((hit) => hit.place.id), ["zoo", "aviary"], "the zoo itself before the aviary");
  const eats = [spot("pub", "pub", "Social Restaurant and Bar"), spot("grill", "restaurant", "Tessaro's")];
  assert.equal(findPlaces(eats, "restaurant", { listed: new Set(["pub", "grill"]) })[0].place.id, "grill", "but not a pub called a restaurant");
});
test("every word people type for a kind leads to a kind that exists", () => {
  const source = readFileSync(new URL("../src/map/mapFilter.js", import.meta.url), "utf8").match(/const CAFES[\s\S]+?shrine: [^\n]+/)[0];
  const kinds = new Set([...VENUE_KINDS, ...ALBUM_KINDS, "monument", "cemetery", "nature_reserve", "amusement_park"]);
  for (const [list] of source.matchAll(/\[[^\]]+\]/g)) for (const kind of JSON.parse(list)) assert.ok(kinds.has(kind), kind);
});
