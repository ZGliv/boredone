import test from "node:test";
import assert from "node:assert/strict";
import { markBeen } from "../src/been/been.js";
import { matchVisits } from "../src/cityBoard.js";
import { decideTonight } from "../src/decide.js";
import { byMonth, factDate, longDay, monthName, shortDay } from "../src/done/boardView.js";
import { filterMemories, memoryOptions, monthLabel } from "../src/memoryFilters.js";
import { backupPayload, displayDate, isLongAgo, LONG_AGO, makeOuting, MAX_OUTINGS, checkCapacity, validateBackup } from "../src/model.js";
import { makeSave } from "../src/saves.js";
import { canonicalAccountOuting } from "../src/syncQueue.js";
import { shortVisitDay, visitDay } from "../src/went/days.js";

const places = Array.from({ length: 6 }, (_, i) => ({ id: `al:town:p${i}`, name: `Museum ${"ABCDEF"[i]}`, category: "museum", set: "culture", lat: 40 + i / 50, lng: -80 }));
const city = { stamps: places, places, placeById: new Map(places.map((p) => [p.id, p])) };
const went = (place, fields = {}) => ({ ...makeOuting(place), status: "visited", visitDate: "2026-12-01", ...fields });
const plan = (place, planDate = "") => ({ ...makeOuting(place), planDate });
const plain = (outings) => outings.map(({ updatedAt, ...rest }) => rest);

test("ticks become visits at once, and a save or a plan for no day becomes the visit", () => {
  const save = makeSave({ place: places[1], url: "https://example.com/a" }), someday = plan(places[2]), friday = plan(places[3], "2026-12-25"), been = went(places[4]);
  const before = [save, someday, friday, been];
  const { outings, made } = markBeen(before, [0, 1, 2, 3, 4].map((i) => ({ place: places[i], rating: i === 1 ? 5 : 0 })), city);
  assert.equal(made, 4); // the fifth was there already
  const at = (i) => outings.filter((o) => o.place.id === places[i].id);
  assert.deepEqual(at(1).map((o) => [o.id, o.status, o.rating, o.visitDate, o.source?.url]), [[save.id, "visited", 5, LONG_AGO, "https://example.com/a"]]);
  assert.deepEqual(at(2).map((o) => [o.id, o.status]), [[someday.id, "visited"]]);
  assert.deepEqual(at(3).map((o) => o.status).sort(), ["planned", "visited"]);
  assert.deepEqual(at(4), [been]);
  assert.equal(matchVisits(places, outings).size, 5);
  for (const o of outings) assert.deepEqual(canonicalAccountOuting(o), o); // an account takes them
  assert.deepEqual(validateBackup(JSON.parse(JSON.stringify(backupPayload({ outings })))), outings);
});

test("a tick finds a place saved under another id", () => {
  const save = makeSave({ place: { ...places[0], id: "ofm-1" } });
  const { outings } = markBeen([save], [{ place: places[0], rating: 0 }], city);
  assert.deepEqual(outings.map((o) => [o.id, o.status]), [[save.id, "visited"]]);
});

test("Undo takes away exactly those, and leaves what was changed since", () => {
  const save = makeSave({ place: places[1] }), again = plan(places[1]), been = went(places[4]), before = [save, again, been];
  const { outings, undo } = markBeen(before, [0, 1, 2].map((i) => ({ place: places[i], rating: 0 })), city);
  assert.equal(outings.length, 4);
  const back = undo(outings);
  assert.deepEqual(plain(back.filter((o) => o.id !== back.at(-1).id)), plain([save, been]));
  // The second record of that place was deleted, and no deleted id is used twice.
  assert.equal(back.at(-1).status, "planned");
  assert.notEqual(back.at(-1).id, again.id);
  const noted = outings.map((o) => (o.place.id === places[2].id ? { ...o, notes: "Rainy", updatedAt: "2030-01-01T00:00:00.000Z" } : o)), later = went(places[5]);
  const kept = undo([later, ...noted]);
  assert.ok(kept.some((o) => o.notes === "Rainy") && kept.includes(later));
  assert.ok(!kept.some((o) => o.place.id === places[0].id));
});

test("too many for the journal changes nothing", () => {
  const full = Array.from({ length: MAX_OUTINGS }, (_, i) => went({ ...places[5], id: `x${i}`, name: `Elsewhere ${i}`, lat: 10 }));
  assert.throws(() => checkCapacity(markBeen(full, [{ place: places[0], rating: 0 }], city).outings), /500/);
});

test("a visit from some time ago never shows a year", () => {
  assert.equal(isLongAgo(LONG_AGO), true);
  for (const day of ["", undefined, "2026-12-01", "1999-01-01"]) assert.equal(isLongAgo(day), false);
  const said = [displayDate, factDate, shortDay, longDay, visitDay, shortVisitDay].map((f) => f(LONG_AGO));
  const visit = went(places[0], { visitDate: LONG_AGO, with: "" }), [group] = byMonth([visit]);
  said.push(monthName(group.month), monthLabel(group.month));
  for (const words of said) assert.equal(words, "Some time ago");
  assert.deepEqual(memoryOptions([visit]).months, []);
  assert.equal(filterMemories([visit], { query: "1900" }).length, 0);
  assert.equal(filterMemories([visit], { query: "some time" }).length, 1);
});

test("the oldest visit is the first of a place, and never one Tonight calls recent", () => {
  const old = went(places[0], { visitDate: LONG_AGO, rating: 5 }), now = went(places[0]);
  assert.equal(matchVisits(places, [now, old]).get(places[0].id).outingId, old.id);
  const { picks } = decideTonight({ outings: [old], places, context: { now: "2026-12-24T19:00:00-05:00", companions: null, energy: null, maxKm: null, location: null } });
  assert.ok(picks.length);
  for (const pick of picks) assert.doesNotMatch(pick.reasons.join(" "), /You went|1900/);
});
