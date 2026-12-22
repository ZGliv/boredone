import test from "node:test";
import assert from "node:assert/strict";
import { openingSpot, ordinal, placeAt, rankedVisits, rankRows, spotOf, standings } from "../src/album/ranks.js";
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
