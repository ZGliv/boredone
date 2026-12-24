import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { albumPlaces, albumRowFor, albumRowNear, albumView, mergePlaces, morePlaces, nearbyAlbumPlaces, nextStamps, spareFor, stampEffect, stampVisits, visitNews } from "../src/album/album.js";
import { likedSets, openingSpot, placeAt, rankOrder, rankRows, verdictAt } from "../src/album/ranks.js";
import { countParts, districts, finishedParts, inOrder } from "../src/album/districts.js";
import { ALBUM_KINDS, SETS, setOf } from "../src/album/kinds.js";
import { placeForOuting, placeStates } from "../src/city/cityPlaces.js";
import { validateOuting } from "../src/model.js";
import { VENUE_KINDS } from "../src/venues.js";
import { ICONS, kindIcon } from "../src/ui/icons.js";

const at = (n) => ({ lat: 40.44 + n * 0.01, lng: -80 });
const stamp = (i, k = "museum", s = 5, n = i) => ({ i: `p${i}`, n: `Place ${n}`, k, s, ...at(i) });
const album = { id: "town", guide: "Town", places: [1, 2, 3, 4].map((i) => stamp(i, i > 2 ? "bar" : "museum")), spares: [stamp(8, "museum"), stamp(9, "bar")] };
const time = "2026-12-01T12:00:00.000Z";
const visit = (id, place, rating = 5, visitDate = "2026-12-01") => ({ id, place, status: "visited", planDate: "", visitDate, notes: "", with: "", rating, photos: [], createdAt: time, updatedAt: time });

test("a city opens its own album by name, even when its centre is far off, else the nearest", () => {
  const index = [["dubai", "Dubai", "", "AE", 25.2, 55.3, 50], ["pittsburgh", "Pittsburgh", "", "US", 40.44, -80, 50], ["carnegie", "Carnegie", "", "US", 40.41, -80.09, 10]];
  assert.equal(albumRowFor({ name: "Dubai", center: { lat: 25.07, lng: 55.17 } }, index)[0], "dubai");
  assert.equal(albumRowFor({ name: "Mt. Lebanon", center: { lat: 40.375, lng: -80.05 } }, index)[0], "carnegie");
  assert.equal(albumRowFor({ name: "Pittsburgh", center: { lat: 40.41, lng: -80.08 } }, index)[0], "pittsburgh");
  assert.equal(albumRowFor({ name: "Nowhere", center: { lat: 0, lng: 0 } }, index), null);
  assert.equal(albumRowNear({ lat: 40.45, lng: -79.9 }, index)[0], "pittsburgh");
  assert.equal(albumRowNear({}, index), null);
});

test("swapping keeps the slot number, offers the same kind first and never repeats a spare", () => {
  const before = albumPlaces(album);
  assert.deepEqual(before.map((p) => p.number), [1, 2, 3, 4]);
  assert.equal(spareFor(album, {}, before[3]).i, "p9");
  const swaps = { p4: "p9" }, after = albumPlaces(album, swaps);
  assert.equal(after[3].name, "Place 9");
  assert.equal(after[3].number, 4);
  assert.equal(spareFor(album, swaps, after[3]).i, "p8");
  const twice = { p4: "p9", p9: "p8" };
  assert.equal(albumPlaces(album, twice)[3].name, "Place 8");
  assert.equal(spareFor(album, twice, after[3]), null);
  // A damaged swap record cannot hang or lose a slot.
  assert.equal(albumPlaces(album, { p1: "p2", p2: "p1", p3: "gone" }).length, 4);
  // A spare put in before it joined the list itself does not stand on it twice.
  const ids = (swaps) => albumPlaces(album, swaps).map((p) => p.id.slice(-2)).join(" ");
  assert.equal(ids({ p1: "p3" }), "p1 p2 p3 p4");
  assert.equal(ids({ p1: "p3", p3: "p8" }), "p8 p2 p3 p4");
  assert.equal(ids({ p1: "p8", p2: "p8" }), "p8 p2 p3 p4");
});

test("a place listed under one name counts for every entry it stands for", () => {
  const joined = { ...album, places: [{ ...stamp(1), i: "Q1", also: ["Q7", "Q9"] }, stamp(2)] }, stamps = albumPlaces(joined);
  const more = morePlaces([["Q7", "Museum of Art", "gallery", 40.6, -80, ["a/ab/A.jpg"], ""], ["Q3", "Elsewhere", "park", 40.7, -80, ["a/ab/B.jpg"], ""], ["Q1", "Place 1", "museum", 40.8, -80, ["a/ab/C.jpg"], ""]]);
  assert.deepEqual(mergePlaces(stamps, more).map((p) => p.name), ["Place 1", "Place 2", "Elsewhere"]);
  for (const id of ["wd:Q1", "wd:Q7", "wd:Q9"]) assert.deepEqual([...stampVisits(stamps, [visit("v1", { id, name: "Museum of Art", lat: 40.6, lng: -80 })]).keys()], ["al:town:Q1"], id);
  assert.equal(stampVisits(stamps, [visit("v1", { id: "wd:Q3", name: "Elsewhere", lat: 40.7, lng: -80 })]).size, 0);
  // Such a visit opens the entry's page, with its photo.
  const places = mergePlaces(stamps, more), byId = new Map(places.map((p) => [p.id, p]));
  assert.equal(placeForOuting({ place: { id: "wd:Q7", name: "Museum of Art", lat: 40.6, lng: -80 } }, places, byId).id, "al:town:Q1");
  assert.equal(placeForOuting({ place: { id: "wd:Q8", name: "Museum of Art", lat: 40.6, lng: -80 } }, places, byId), null);
  // Two museums in one entry are two visits, and one place ticked off.
  assert.equal(stampVisits(stamps, [visit("v1", { id: "wd:Q7", name: "Museum of Art", lat: 40.6, lng: -80 }), visit("v2", { id: "wd:Q9", name: "Museum of Bones", lat: 40.6, lng: -80 })]).size, 1);
});

test("a stamp survives being saved and read back, and fills by id or as the same venue", () => {
  const stamps = albumPlaces(album), kept = validateOuting(visit("v1", stamps[0]));
  assert.equal(kept.place.id, "al:town:p1");
  assert.equal(placeStates(stamps, [kept]).get("al:town:p1"), "done");
  const old = visit("v2", { id: "overture-9", name: "Place 2", ...at(2) });
  assert.equal(placeStates(stamps, [old]).get("al:town:p2"), "done");
});

test("the guide's copy of a stamp is folded in, not listed twice", () => {
  const guide = [{ id: "ofm-1", name: "Place 1", ...at(1), category: "museum", address: "1 Main St" }, { id: "ofm-2", name: "Elsewhere", ...at(6), category: "bar" }];
  const merged = mergePlaces(albumPlaces(album), guide);
  assert.equal(merged.length, 5);
  assert.equal(merged[0].id, "al:town:p1");
  assert.equal(merged[0].address, "1 Main St");
  assert.equal(mergePlaces([], guide), guide);
});

test("putting a place at a spot keeps everyone else's order, and the verdict follows the spot", () => {
  const food = (id, rating) => visit(id, { id: `r-${id}`, name: `Diner ${id}`, category: "restaurant", ...at(1) }, rating);
  const outings = [food("a", 5), food("b", 5), food("c", 3), food("d", 1)], mine = food("m", 3);
  let ranks = { food: { 5: ["a", "b"], 3: ["c"], 1: ["d"] } };
  const rows = rankRows(ranks, outings, mine), ids = () => rankRows(ranks, [...outings, mine], food("none", 5)).map((r) => r.outing.id);
  assert.deepEqual(rows.map((r) => r.outing.id), ["a", "b", "c", "d"]);
  assert.equal(openingSpot(rows, 5), 1);
  assert.equal(openingSpot(rows, 1), 3);
  assert.equal(verdictAt(rows, 0, 3), 5);
  assert.equal(verdictAt(rows, 2, 3), 3);
  assert.equal(verdictAt(rows, 4, 3), 1);
  for (let spot = 0; spot <= 4; spot++) {
    mine.rating = verdictAt(rows, spot, 3);
    ranks = placeAt(ranks, [...outings, mine], mine, spot);
    const want = ["a", "b", "c", "d"]; want.splice(spot, 0, "m");
    assert.deepEqual(ids(), want);
  }
});

test("a list falls into named parts that together hold every place once", () => {
  const near = (i, district) => ({ id: `d${i}`, number: i, set: "eat", district, lat: 40.44 + (i % 5) * 0.001 + (district === "North" ? 0.03 : 0), lng: -80 });
  const places = [...Array.from({ length: 8 }, (_, i) => near(i + 1, "Old Town")), ...Array.from({ length: 5 }, (_, i) => near(i + 9, "North")), { ...near(14, "Island"), lat: 41.4 }];
  const parts = districts(places, { lat: 40.44, lng: -80 });
  assert.deepEqual(parts.map((p) => [p.name, p.places.length]), [["Old Town", 8], ["North", 5], ["Further out", 1]]);
  assert.equal(new Set(parts.flatMap((p) => p.places.map((x) => x.id))).size, 14);
  assert.deepEqual(districts(places.slice(0, 5), { lat: 40.44, lng: -80 }).map((p) => p.name), [""]);
});

// Eight places in Old Town, five in North and two far out on their own.
const TOWN = Array.from({ length: 15 }, (_, i) => ({ id: `t${i}`, name: `Spot ${i}`, number: i + 1, set: "eat", category: "bar", weight: 5, district: i < 8 ? "Old Town" : i < 13 ? "North" : `Island ${i}`, lat: (i < 8 ? 40.44 : i < 13 ? 40.48 : 41 + i) + i * 0.0001, lng: -80 }));
const went = (n, from = 0) => TOWN.slice(from, from + n).map((place) => visit(`v-${place.id}`, place));
const partsAfter = (outings) => countParts(districts(TOWN, TOWN[0]), stampVisits(TOWN, outings));

test("a part of town to finish has a name, three places or more, and is the same wherever you stand", () => {
  const parts = districts(TOWN, TOWN[0]), from = districts(TOWN, TOWN[12]);
  assert.deepEqual(parts.map((p) => [p.name, !!p.area]), [["Old Town", true], ["North", true], ["Further out", false]]);
  assert.deepEqual(from.map((p) => p.name), ["North", "Old Town", "Further out"]);
  const held = (list) => Object.fromEntries(list.map((p) => [p.name, p.places.map((x) => x.id)]));
  assert.deepEqual(held(parts), held(from));
  assert.ok(districts(TOWN.map((p) => ({ ...p, district: "" })), TOWN[0]).every((p) => !p.area), "kinds are no part of town");
  assert.deepEqual(districts(TOWN.slice(0, 6), TOWN[0]).map((p) => [p.name, !!p.area]), [["", false]]);
  assert.equal(districts(TOWN.map((p) => ({ ...p, district: "Old Town", lat: 40.44 })), TOWN[0])[0].area, false, "all of the list is the city");
  const long = (name) => districts(TOWN.map((p) => ({ ...p, district: name[+(p.number > 6)], lat: 40.44 })), TOWN[0])[0].short;
  assert.equal(long(["Lawrenceville", "Lawrenceville"]), "Lawrenceville");
  // Named after its biggest, with two others joined to it.
  const joined = (name) => districts(TOWN.map((p, i) => ({ ...p, district: i < 5 ? name : i < 13 ? "Elsewhere" : `Bit ${i}`, lat: (i < 5 || i > 12 ? 40.44 : 40.48) + i * 0.0001 })), TOWN[0])[0];
  assert.deepEqual([joined("7th Arrondissement").name, joined("7th Arrondissement").short], ["7th Arrondissement and nearby", "7th Arrondissement"]);
  assert.deepEqual([joined("Strip District").short, joined("Samphanthawong").short], ["Strip District and nearby", "Samphanthawong"], "a long word leaves no room for the rest");
  assert.deepEqual(["7th Arrondissement", "Strip District", "French Quarter", "Old Town"].map((name) => joined(name).within), ["the 7th Arrondissement", "the Strip District and nearby", "the French Quarter and nearby", "Old Town and nearby"], "as a sentence has it");
  assert.deepEqual(["Centro Storico Nord e Est", "Centro Storico Sud e Est"].map((name) => joined(name).short), ["Centro Storico Nord e Est", "Centro Storico Sud e Est"], "a name that fits is never cut");
  assert.equal(long(["Charlottenburg-Wilmersdorf-Nord", "Charlottenburg-Wilmersdorf-Nord"]), "Charlottenburg-Wilmersdorf…");
  assert.equal(long(["Historischer Ortskern - Centro Storico", "Historischer Ortskern - Centro Storico"]), "Historischer Ortskern…");
  assert.equal(districts(TOWN, TOWN[0], { city: "Old Town" })[0].area, false, "the city's own name is the whole list's");
});

test("in a part the best known come first, and a photo only settles ties", () => {
  const [part] = districts(TOWN.slice(0, 5).map((p, i) => ({ ...p, weight: [5, 9, 5, 9, 7][i], ...((i === 2 || i === 3) && { mapPhoto: {} }) })), TOWN[0]);
  assert.deepEqual(part.places.map((p) => p.id), ["t3", "t1", "t4", "t2", "t0"]);
});

test("finished parts come after the rest, unless all is done", () => {
  const parts = partsAfter(went(8)), folded = finishedParts(parts);
  assert.deepEqual([...folded], ["Old Town"]);
  assert.deepEqual(inOrder(parts, TOWN[0], folded).map((p) => `${p.name} ${p.done}`), ["North 0", "Further out 0", "Old Town 8"]);
  assert.equal(finishedParts(partsAfter(went(15))).size, 0);
});

test("after a visit: how far the part of town is, else the list", () => {
  const after = (n, from = 0) => { const all = went(n, from); return visitNews(TOWN, all, all.at(-1), partsAfter([]), "Testville"); };
  assert.equal(after(1).text, "1 of 15 in Testville");
  assert.equal(after(2).text, "2 of 8 in Old Town");
  assert.deepEqual([after(7).text, after(7).see.id], ["One left in Old Town", "t7"]);
  assert.deepEqual(after(8), { text: "That is all 8 in Old Town" });
  assert.equal(after(15).text, "That is all 15 in Testville");
  assert.equal(after(2, 13).text, "2 of 15 in Testville", "further out is no part");
  const again = visit("again", TOWN[0]);
  assert.equal(visitNews(TOWN, went(3), again, partsAfter(went(3)), "Testville").text, "Saved");
  assert.equal(visitNews(TOWN, [], visit("x", { id: "x", name: "Diner", lat: 0, lng: 0 }), partsAfter([]), "Testville").text, "In your journal");
});

test("up next leads on in a part begun, one from each", () => {
  const outings = [...went(3), ...went(4, 8)], states = placeStates(TOWN, outings);
  const rows = nextStamps(TOWN.map((p) => (p.id === "t13" ? { ...p, weight: 9 } : p)), states, { parts: partsAfter(outings) });
  assert.deepEqual(rows.slice(0, 4).map((r) => [r.stamp.id, r.part]), [["t12", "One left in North"], ["t3", "5 left in Old Town"], ["t13", undefined], ["t4", undefined]]);
  assert.ok(nextStamps(TOWN, new Map(), { parts: partsAfter([]) }).every((r) => !r.part), "none begun");
});

test("a district named only in another script is left out", () => {
  const named = (h) => albumPlaces({ ...album, places: [{ ...album.places[0], h }] })[0].district;
  assert.deepEqual(["Polish Hill", "Þingholt", "智德社区", undefined].map(named), ["Polish Hill", "Þingholt", "", ""]);
  assert.deepEqual(["新口岸填海區 Zona de Aterros", "Orangers ⵉⵍⵍⵉⵎⵓⵏ الليمون", "Sector 7 - 第七"].map(named), ["Zona de Aterros", "Orangers", "Sector 7"]);
});

test("places joined under one district are near each other", () => {
  const at = (i, district, lat) => ({ id: `d${i}`, number: i, set: "eat", district, lat, lng: -80 });
  const places = [...Array.from({ length: 12 }, (_, i) => at(i + 1, "Centre", 40.44)), at(13, "Close", 40.45), at(14, "Across town", 40.485)];
  assert.deepEqual(districts(places, places[0]).map((p) => [p.name, p.places.length]), [["Centre and Close", 13], ["Further out", 1]]);
});

test("a visit reports the stamp it fills once", () => {
  const stamps = albumPlaces(album), first = visit("v1", stamps[0]);
  const effect = stampEffect(stamps, [first], first);
  assert.equal(effect.done, 1);
  assert.equal(effect.set.name, "Culture");
  assert.equal(stampEffect(stamps, [first], visit("v2", stamps[0])), null);
  assert.equal(stampEffect(stamps, [], visit("v3", { id: "x", name: "Far", lat: 0, lng: 0 })), null);
});

test("a town with no guide still gets a short, steady list", () => {
  const kinds = ["restaurant", "museum", "park", "bar", "cafe"];
  const guide = Array.from({ length: 60 }, (_, i) => ({ id: `g${i}`, name: `G${i}`, category: kinds[i % 5], lat: 40 + i * 0.001, lng: -80, website: "https://x.example/" }));
  const list = nearbyAlbumPlaces(guide, { lat: 40, lng: -80 });
  assert.equal(list.length, 20);
  assert.ok(new Set(list.map((p) => p.set)).size >= 4);
  assert.deepEqual(nearbyAlbumPlaces(guide, { lat: 40, lng: -80 }, new Set([list[3].id])).map((p) => p.id), list.map((p) => p.id));
  const off = guide.find((p) => !list.some((s) => s.id === p.id)), withOff = nearbyAlbumPlaces(guide, { lat: 40, lng: -80 }, new Set([off.id]));
  assert.ok(withOff.some((p) => p.id === off.id));
  assert.equal(withOff.length, 20);
  assert.deepEqual(withOff.slice(0, 19).map((p) => p.id), list.slice(0, 19).map((p) => p.id));
});

test("a town's list is short rather than padded: few bookshops, no bike rentals, not all food", () => {
  const center = { lat: 40, lng: -80 };
  const make = (kinds, extra = {}) => kinds.flatMap(([kind, n]) => Array.from({ length: n }, (_, i) => ({ id: `${kind}${i}`, name: `The ${kind} ${i}`, category: kind, lat: 40 + i * 0.001, lng: -80, ...extra })));
  const kindsOf = (list) => list.map((p) => p.category), eats = (list) => kindsOf(list).filter((k) => ["restaurant", "cafe", "bar"].includes(k)).length;
  const bare = nearbyAlbumPlaces(make([["restaurant", 20], ["bar", 20], ["park", 20], ["books", 5], ["bicycle_rental", 9]]), center);
  assert.equal(bare.length, 8, "nothing to go by past the first eight");
  assert.equal(kindsOf(bare).filter((k) => k === "books").length, 1);
  assert.ok(!kindsOf(bare).includes("bicycle_rental"));
  assert.equal(nearbyAlbumPlaces([...make([["books", 3], ["park", 3]], { website: "https://x.example/" }), ...make([["museum", 2]])], center)[0].category, "museum", "a bookshop waits for the museums");
  const cared = nearbyAlbumPlaces(make([["restaurant", 20], ["cafe", 20], ["bar", 20], ["park", 9]], { website: "https://x.example/" }), center);
  assert.equal(cared.length, 20);
  assert.ok(eats(cared) <= 12, `${eats(cared)} of 20 are food and drink`);
  assert.equal(nearbyAlbumPlaces(make([["restaurant", 20], ["bar", 20], ["museum", 1]]), center).length, 5, "one museum among bars still makes five");
  assert.equal(nearbyAlbumPlaces(make([["restaurant", 30]]), center).length, 8, "a town with only food has a list of food");
  const all = make([["restaurant", 30]]), been = all.slice(12, 24).map((p) => p.id);
  const after = nearbyAlbumPlaces(all, center, new Set(been)).map((p) => p.id);
  assert.ok(been.every((id) => after.includes(id)), "wherever you have been stays on it");
});

test("the next stamp weighs fame, distance and saves, says why, and never repeats a done one", () => {
  const stamps = albumPlaces({ ...album, places: [stamp(1, "museum", 10), stamp(2, "museum", 5), stamp(30, "bar", 5)] });
  const states = new Map();
  assert.equal(nextStamps(stamps, states)[0].stamp.id, "al:town:p1");
  assert.equal(nextStamps(stamps, states)[0].why, "One the city is known for");
  const near = nextStamps(stamps, states, { here: at(30) })[0];
  assert.equal(near.stamp.id, "al:town:p30");
  assert.equal(near.why, "Close to you");
  states.set("al:town:p2", "saved");
  assert.equal(nextStamps(stamps, states)[0].stamp.id, "al:town:p2");
  states.set("al:town:p1", "done");
  assert.ok(nextStamps(stamps, states).every((row) => row.stamp.id !== "al:town:p1"));
  assert.equal(nextStamps(stamps, states, { skip: ["al:town:p2", "al:town:p30"] }).length, 0);
  const lovedOne = visit("x", { id: "x", name: "Point State Park", category: "bar", ...at(3) });
  assert.equal(nextStamps(stamps.filter((s) => s.set === "drink"), new Map(), { liked: likedSets([lovedOne]) })[0].why, "Because you loved Point State Park");
});

test("rankings keep food apart from sights, follow a changed verdict and forget deleted visits", () => {
  const bar = visit("a", { id: "1", name: "A", category: "bar", ...at(1) }), museum = visit("b", { id: "2", name: "B", category: "museum", ...at(2) });
  assert.deepEqual(rankRows({}, [bar, museum], museum), []);
  const ranks = { food: { 5: ["gone", "a"], 3: [], 1: [] } };
  assert.deepEqual(rankOrder(ranks, [bar], "food", 5).map((o) => o.id), ["a"]);
  const worse = { ...bar, rating: 1 };
  assert.deepEqual([5, 1].map((tier) => rankOrder(ranks, [worse], "food", tier).map((o) => o.id)), [[], ["a"]]);
  const moved = placeAt(ranks, [worse], worse, 0);
  assert.deepEqual(moved.food[5], ["gone"]);
  assert.deepEqual(moved.food[1], ["a"]);
});

test("every kind has one set, a drawing and an icon", () => {
  assert.equal(new Set(ALBUM_KINDS).size, ALBUM_KINDS.length);
  for (const kind of [...ALBUM_KINDS, ...VENUE_KINDS]) {
    assert.ok(SETS.some((set) => set.id === setOf(kind)), kind);
    assert.ok(ICONS[kindIcon(kind)]);
  }
  for (const kind of ALBUM_KINDS) assert.notEqual(kindIcon(kind), "place", kind);
});

test("the map opens on the middle of the list, not on an outlier", () => {
  const view = albumView([1, 2, 3, 4, 5, 90].map((n) => ({ ...at(n) })));
  assert.ok(Math.abs(view.center.lat - at(4).lat) < 1e-9);
  assert.ok(view.zoom >= 11 && view.zoom <= 14);
  assert.equal(albumView([]), null);
});

test("any branch of a place to eat fills its stamp; a namesake museum or a far city does not", () => {
  const stamps = albumPlaces({ id: "t", guide: "T", spares: [], places: [{ i: "pb", n: "Primanti Brothers", k: "restaurant", s: 9, ...at(1) }, { i: "cm", n: "City Museum", k: "museum", s: 9, ...at(2) }] });
  const seen = (name, spot) => [...stampVisits(stamps, [visit("v", { id: "x", name, ...spot })]).keys()];
  assert.deepEqual(seen("Primanti Bros.", at(5)), ["al:t:pb"]);
  assert.deepEqual(seen("Primanti Bros. at PNC Park", at(5)), ["al:t:pb"]);
  assert.deepEqual(seen("Primanti Bros.", at(500)), []);
  assert.deepEqual(seen("City Museum", at(5)), []);
});

test("a list made from the map skips entries nobody would set out for", () => {
  const names = ["Unknown [38]", "Grocery", "custom", "the shake maker", "Estación EnCicla Dian", "Sunset Cafe", "Sunset Cafe", "Museo de Antioquia", "博物馆"];
  const guide = names.map((name, i) => ({ id: `g${i}`, name, category: "museum", lat: 40 + i * 0.001, lng: -80 }));
  assert.deepEqual(nearbyAlbumPlaces(guide, { lat: 40, lng: -80 }).map((p) => p.name).sort(), ["Museo de Antioquia", "Sunset Cafe", "博物馆"].sort());
});

test("each list credits where it came from", () => {
  assert.equal(albumPlaces(album)[0].sourceUrl, "https://en.wikivoyage.org/wiki/Town");
  const wiki = albumPlaces({ id: "m", source: "wikipedia", spares: [], places: [{ ...stamp(1), n: "Plaza Botero", w: "Botero Plaza" }] })[0];
  assert.equal(wiki.source, "Wikipedia");
  assert.equal(wiki.sourceUrl, "https://en.wikipedia.org/wiki/Botero_Plaza");
  const entry = albumPlaces({ id: "m", source: "wikidata", spares: [], places: [{ ...stamp(1), i: "Q42", w: "Sassi di Matera" }] })[0];
  assert.deepEqual([entry.source, entry.sourceUrl, entry.title], ["Wikidata", "https://www.wikidata.org/wiki/Q42", "Sassi di Matera"]);
});

test("the last two of a set are said in plain words", () => {
  const sights = [1, 2, 3].map((n) => ({ id: `s${n}`, name: `Sight ${n}`, set: "sights", weight: 5, number: n, ...at(n) }));
  const why = (done) => nextStamps(sights, new Map(done.map((id) => [id, "done"])))[0].why;
  assert.equal(why(["s1"]), "One of the last two sights");
  assert.equal(why(["s1", "s2"]), "The last of the sights");
});
