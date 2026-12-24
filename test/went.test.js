import test from "node:test";
import assert from "node:assert/strict";
import { mergeRanks, numbersAt, openingSpot, overruled, placeAt, rankedVisits, rankRows, spotOf, standings, unplaced, without } from "../src/album/ranks.js";
import { mergeSwaps } from "../src/album/albumData.js";
import { backupPayload, validateBackup } from "../src/model.js";
import { planDay, visitDay } from "../src/went/days.js";

const visit = (id, name, rating = 5, place = {}) => ({ id, status: "visited", visitDate: "2026-12-01", rating, place: { id: `p-${id}`, name, category: "restaurant", lat: 40.44, lng: -80, ...place } });

test("a visit opened again is where it was left, and keeping it there changes nothing", () => {
  const outings = [visit("a", "A"), visit("b", "B"), visit("c", "C", 3), visit("d", "D", 3), visit("e", "E", 1)], ranks = { food: { 5: ["b", "a"], 3: ["d", "c"], 1: ["e"] }, go: { 5: [], 3: [], 1: [] } };
  for (const [id, spot] of [["b", 0], ["a", 1], ["d", 2], ["c", 3], ["e", 4]]) {
    const mine = outings.find((o) => o.id === id);
    assert.equal(spotOf(ranks, outings, mine), spot);
    assert.deepEqual(placeAt(ranks, outings, mine, spot), ranks);
  }
  assert.equal(spotOf(ranks, outings, visit("new", "New")), null);
  assert.equal(spotOf(ranks, outings, { ...outings[0], rating: 0 }), null);
});

test("the spot you keep is the spot the ranking shows", () => {
  const outings = [visit("a", "A"), visit("b", "B"), visit("c", "C", 3), visit("again", "A", 5, { id: "p-a" })], ranks = { food: { 5: ["a", "again", "b"], 3: ["c"], 1: [] } }, mine = visit("m", "M", 3);
  const rows = rankRows(ranks, outings, mine), at = openingSpot(rows, 3);
  assert.deepEqual(rows.map((r) => r.outing.id), ["a", "b", "c"]);
  const shown = rankedVisits(placeAt(ranks, outings, mine, at), [...outings, mine], "food").map((r) => r.outing.id);
  assert.equal(shown.indexOf("m"), at);
});

test("been twice, the newest word is the one that counts", () => {
  const then = visit("a", "Kura"), now = { ...visit("b", "Kura", 1), visitDate: "2026-12-20" }, other = visit("c", "Diner", 3);
  const ranks = { food: { 5: ["a"], 3: ["c"], 1: ["b"] } };
  assert.deepEqual(rankedVisits(ranks, [then, now, other], "food").map((r) => r.outing.id), ["c", "b"]);
  assert.deepEqual(rankRows(ranks, [then, now, other], visit("m", "New")).map((r) => r.outing.id), ["c", "b"]);
  assert.deepEqual(standings(ranks, [then, now, other]).spot(then), { rank: 2, among: "food and drink" });
  assert.equal(standings(ranks, [then]).spot(visit("z", "Elsewhere")), null);
});

test("going again and saying the same keeps the spot the place had", () => {
  const outings = [visit("a", "A"), visit("b", "B"), visit("c", "C"), visit("d", "D", 3)], ranks = { food: { 5: ["b", "a", "c"], 3: ["d"], 1: [] } };
  const again = { ...visit("b2", "B", 5, { id: "p-b" }), visitDate: "2026-12-20" }, at = spotOf(ranks, outings, again);
  assert.equal(at, 0);
  assert.deepEqual(rankedVisits(placeAt(ranks, outings, again, at), [...outings, again], "food").map((r) => r.outing.place.name), ["B", "A", "C", "D"]);
  // Another verdict has no spot to go back to.
  assert.equal(spotOf(ranks, outings, { ...again, rating: 3 }), null);
});

test("an older visit that the newest one contradicts is offered no spot", () => {
  const then = { ...visit("a", "Kura", 3), visitDate: "2026-11-02" }, now = { ...visit("b", "Kura", 1, { id: "p-a" }), visitDate: "2026-12-20" }, outings = [then, now, visit("c", "Diner")];
  assert.equal(overruled(outings, { ...then, rating: 5 }), true);
  assert.equal(overruled(outings, { ...then, rating: 1 }), false); // they agree
  assert.equal(overruled(outings, { ...then, rating: 0 }), false);
  assert.equal(overruled(outings, { ...then, rating: 5, visitDate: "2026-12-21" }), false); // now the newest
  assert.equal(overruled(outings, { ...now, rating: 5 }), false);
});

test("a rated place nobody compared waits without a number, and goes on waiting when another is placed", () => {
  const outings = [visit("a", "A"), visit("b", "B"), visit("c", "C"), visit("d", "D", 3), visit("e", "E", 3)], ranks = { food: { 5: ["a"], 3: ["d"], 1: [] } };
  const shown = (r) => rankedVisits(r, outings, "food").map((row) => [row.outing.id, row.rank]);
  assert.deepEqual(shown(ranks), [["a", 1], ["b", null], ["c", null], ["d", null], ["e", null]]);
  assert.deepEqual(unplaced(ranks, outings).map((o) => o.id), ["b", "c", "e"]);
  assert.equal(standings(ranks, outings).spot(outings[1]), null);
  // One liked less has its spot, but no number while a better one waits.
  assert.equal(standings(ranks, outings).spot(outings[3]), null);
  assert.deepEqual(standings(ranks, outings.filter((o) => !["b", "c"].includes(o.id))).spot(outings[3]), { rank: 2, among: "food and drink" });
  // Only places with a spot are compared with, or moved past.
  assert.deepEqual(rankRows(ranks, outings, outings[1]).map((r) => r.outing.id), ["a", "d"]);
  assert.equal(spotOf(ranks, outings, outings[1]), null);
  const next = placeAt(ranks, outings, outings[1], 0);
  assert.deepEqual(next.food, { 5: ["b", "a"], 3: ["d"], 1: [] });
  assert.deepEqual(shown(next), [["b", 1], ["a", 2], ["c", null], ["d", null], ["e", null]]);
});

test("the only place with its verdict has its spot, and keeps it once compared", () => {
  const a = visit("a", "A"), b = visit("b", "B");
  assert.deepEqual(rankedVisits({}, [a], "food").map((r) => r.rank), [1]);
  assert.deepEqual(unplaced({}, [a]), []);
  assert.deepEqual(rankRows({}, [a], b).map((r) => r.outing.id), ["a"]);
  assert.deepEqual(placeAt({}, [a], b, 1).food[5], ["a", "b"]);
  // Two that nobody compared: neither is first. Placing one settles both.
  assert.deepEqual(unplaced({}, [a, b]).map((o) => o.id), ["a", "b"]);
  assert.deepEqual(rankRows({}, [a, b], a).map((r) => r.outing.id), ["b"]);
  assert.deepEqual(unplaced(placeAt({}, [a, b], a, 0), [a, b]), []);
});

test("where all with a verdict are waiting, the newest is compared with, and only the answer gives the two a spot", () => {
  const outings = ["a", "b", "c"].map((id, i) => ({ ...visit(id, id.toUpperCase()), visitDate: `2026-12-0${3 - i}` })), fine = visit("f", "F", 3), mine = visit("m", "M");
  const all = [...outings, fine], ids = (v, from = all) => rankRows({}, from, v).map((r) => r.outing.id);
  assert.deepEqual(ids(mine), ["a", "f"]);
  assert.equal(spotOf({}, all, mine), null);
  assert.deepEqual(ids(outings[0]), ["b", "f"]);
  // Another verdict is told nothing about them: they have no number to be below.
  assert.deepEqual(ids({ ...mine, rating: 3 }), ["f"]);
  const next = placeAt({}, all, mine, 1);
  assert.deepEqual(next.food[5], ["a", "m"]);
  assert.deepEqual(unplaced(next, [...all, mine]).map((o) => o.id), ["b", "c"]);
  assert.deepEqual(rankedVisits(next, [...all, mine], "food").map((r) => r.rank), [1, 2, null, null, null]);
});

test("the only \"Not again\" is not #1 while three you loved wait", () => {
  const loved = ["a", "b", "c"].map((id) => visit(id, id.toUpperCase())), bad = visit("m", "M", 1), all = [...loved, bad];
  assert.deepEqual(rankedVisits({}, all, "food").map((r) => [r.outing.id, r.rank]), [["a", null], ["b", null], ["c", null], ["m", null]]);
  assert.equal(standings({}, all).spot(bad), null);
  // It is not one of those to put in order: there is nothing to hold it against.
  assert.deepEqual(unplaced({}, all).map((o) => o.id), ["a", "b", "c"]);
  // Nor is it promised a number while it is written down, until the three have theirs.
  assert.equal(numbersAt({}, loved, { ...bad, status: "planned" }, 0).get("m"), null);
  assert.equal(numbersAt({ food: { 5: ["b", "a", "c"] } }, loved, bad, 3).get("m"), 4);
  assert.deepEqual([...numbersAt({ food: { 5: ["b", "a", "c"] } }, all, { ...bad, rating: 5 }, 1)], [["b", 1], ["m", 2], ["a", 3], ["c", 4]]);
});

test("changing a visit that has its spot gives none to one that waits", () => {
  const a = visit("a", "A"), b = visit("b", "B"), c = visit("c", "C"), ranks = { food: { 5: ["a"], 3: [], 1: [] } };
  for (const outings of [[a, b], [a, b, c]]) {
    assert.deepEqual(rankRows(ranks, outings, a), []);
    assert.equal(spotOf(ranks, outings, a), 0);
    assert.deepEqual(placeAt(ranks, outings, a, 0).food[5], ["a"]);
  }
});

test("a visit whose spot was put off keeps its verdict and none of its old number", () => {
  const a = visit("a", "A", 3), b = visit("b", "B", 3), c = visit("c", "C"), ranks = { food: { 5: ["a", "c"], 3: ["b"], 1: [] } };
  assert.deepEqual(rankedVisits(ranks, [a, b, c], "food").map((r) => [r.outing.id, r.rank]), [["c", 1], ["b", 2], ["a", null]]);
  assert.deepEqual(placeAt(ranks, [a, b, c], a, 1).food, { 5: ["c"], 3: ["a", "b"], 1: [] });
});

test("skipping a place skips every visit to it, whatever each said, and loses no spot", () => {
  const a = visit("a", "A"), b = visit("b", "B"), save = { id: "s", status: "saved", place: null };
  for (const rating of [5, 1]) {
    const older = visit("c1", "C"), newer = { ...visit("c2", "C", rating), visitDate: "2026-12-09" }, bad = ["d", "e"].map((id) => visit(id, id.toUpperCase(), 1));
    const outings = [a, b, older, newer, ...bad, save], ranks = { food: { 5: ["a", "b"], 3: [], 1: ["d", "e"] } };
    assert.deepEqual(unplaced(ranks, outings).map((o) => o.place.name), ["C"]);
    const among = without(outings, [unplaced(ranks, outings)[0]]);
    assert.deepEqual(among.map((o) => o.id), ["a", "b", "d", "e", "s"]);
    assert.deepEqual(unplaced(ranks, among), []);
  }
  // The older visit had its spot: placing another among the rest keeps it.
  const older = visit("c1", "C"), newer = { ...visit("c2", "C", 1), visitDate: "2026-12-09" }, outings = [a, b, older, newer], ranks = { food: { 5: ["a", "c1"], 3: [], 1: [] } };
  assert.deepEqual(placeAt(ranks, outings, b, 0, without(outings, [newer])).food[5], ["b", "a", "c1"]);
});

test("a backup carries your order and swaps, behind what is already here", () => {
  const outings = ["a", "b", "c"].map((id) => ({ ...visit(id, id.toUpperCase()), createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", photos: [] }));
  const ranks = { food: { 5: ["c", "a", "b"], 3: [], 1: [] }, go: { 5: [], 3: [], 1: [] } }, swaps = { pittsburgh: { x: "y" } };
  const file = JSON.parse(JSON.stringify({ ...backupPayload({ outings }), ranks, swaps }));
  assert.equal(file.version, 1);
  assert.equal(validateBackup(file).length, 3); // the check older versions make too
  assert.deepEqual(mergeRanks({}, file.ranks), ranks);
  assert.deepEqual(mergeSwaps({}, file.swaps), swaps);
  assert.deepEqual(mergeRanks({ food: { 5: ["b", "new"] } }, file.ranks).food[5], ["b", "new", "c", "a"]);
  assert.deepEqual(mergeRanks({}, file.ranks, new Map([["a", "copy"]])).food[5], ["c", "copy", "b"]);
  // An old file has neither key, a damaged one has nonsense: what is here stays.
  for (const bad of [undefined, null, 7, "x", [], { food: 3 }, { food: { 5: "abc", 3: [1, null, {}] } }]) assert.deepEqual(mergeRanks(ranks, bad), ranks);
  for (const bad of [undefined, null, 7, "x", ["a"], { pittsburgh: 3 }, { pittsburgh: { a: 1, b: null } }]) assert.deepEqual(mergeSwaps(swaps, bad), swaps);
});

test("swaps from a backup never undo one made here or use a spare twice", () => {
  assert.deepEqual(mergeSwaps({ pgh: { x: "y" } }, { pgh: { x: "z", v: "y", w: "q" }, nyc: { a: "b" } }), { pgh: { x: "y", w: "q" }, nyc: { a: "b" } });
});

test("one name in two far cities is two places, at two corners of one city it is one", () => {
  const here = visit("a", "Chinatown"), there = visit("b", "Chinatown", 5, { lat: 51.51, lng: -0.13 }), near = visit("c", "Chinatown", 5, { lat: 40.45 });
  assert.deepEqual(rankedVisits({}, [here, there], "food").length, 2);
  assert.deepEqual(rankedVisits({}, [here, near], "food").length, 1);
  assert.deepEqual(rankRows({}, [here, there], near).map((r) => r.outing.id), ["b"]);
});

test("days read as people say them", () => {
  assert.equal(visitDay("2026-12-22", "2026-12-22"), "Today, December 22");
  assert.equal(visitDay("2026-12-31", "2027-01-01"), "Yesterday, December 31, 2026");
  assert.equal(visitDay("2026-11-12", "2026-12-22"), "Thursday, November 12");
  assert.equal(visitDay(""), "");
  assert.equal(planDay("2026-12-22", "2026-12-22"), "Tonight");
  assert.equal(planDay("2026-12-25", "2026-12-22"), "Friday");
  assert.equal(planDay("2026-12-29", "2026-12-22"), "Dec 29");
  assert.equal(planDay("2026-12-01", "2026-12-22"), "Dec 1");
  assert.equal(planDay("", "2026-12-22"), "");
});
