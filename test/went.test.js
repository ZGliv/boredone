import test from "node:test";
import assert from "node:assert/strict";
import { mergeRanks, openingSpot, ordinal, overruled, placeAt, rankedVisits, rankRows, spotOf, standings } from "../src/album/ranks.js";
import { mergeSwaps } from "../src/album/albumData.js";
import { backupPayload, validateBackup } from "../src/model.js";
import { bounds, widestSpot } from "../src/shapes/draw.js";
import { fitName, pieces } from "../src/place/fitName.js";
import { planDay, visitDay } from "../src/went/days.js";

const visit = (id, name, rating = 5, place = {}) => ({ id, status: "visited", visitDate: "2026-12-01", rating, place: { id: `p-${id}`, name, category: "restaurant", lat: 40.44, lng: -80, ...place } });

test("ranks are said the way people say them", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "103rd", "111th"]);
});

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

test("a name is as large as its longest word allows, in no more lines than it needs", () => {
  const words = (...ws) => ws.map((w, i) => ({ w, gap: i > 0 })), size = (ws, room = 350) => fitName(words(...ws), 0.2, room);
  assert.equal(size([2]), 76); // a short name stops growing
  assert.equal(size([2.9, 3.4]), 53); // one line that fills the width
  assert.equal(size([3.4, 0.9, 3.4]), 76); // too long for one large line: two
  assert.ok(size([9]) * 9 <= 350);
  assert.equal(size([40]), 28); // never too small to read; the word then breaks
  for (const room of [320, 350, 440]) for (const ws of [[3, 3, 1, 1, 1, 3, 3], [4, 1, 3, 1, 2, 5, 2]]) assert.ok(size(ws, room) * Math.max(...ws) <= room);
  assert.deepEqual(pieces("Café 銀座 Lion").map((p) => [p.text, p.gap]), [["Café", false], ["銀", true], ["座", false], ["Lion", true]]);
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

test("the word on a building stands inside it, clear of a courtyard", () => {
  const block = [[[0, 0], [40, 0], [40, 40], [0, 40]], [[10, 15], [10, 35], [30, 35], [30, 15]]], spot = widestSpot(block, 3), b = bounds(block);
  // Of equally wide spots, the one in the middle.
  assert.ok(Math.abs(widestSpot([[[0, 0], [40, 0], [40, 40], [0, 40]]], 3).y - 20) < 2);
  assert.ok(spot.w > 25 && spot.y + spot.w / 6 <= 15.01 && spot.x - spot.w / 2 >= b.x && spot.x + spot.w / 2 <= b.x + b.w);
});
