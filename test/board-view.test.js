import test from "node:test";
import assert from "node:assert/strict";
import { verdictLabel, VERDICTS, visitFacts, byMonth, monthName, toggleName, hasName, factDate, shortDay, longDay } from "../src/done/boardView.js";

test("verdicts keep older ratings' words", () => {
  assert.deepEqual(VERDICTS.map((v) => v.value), [5, 3, 1]);
  assert.equal(verdictLabel(5), "Loved it");
  assert.equal(verdictLabel(4), "Good");
  assert.equal(verdictLabel(0), "");
});

test("byMonth groups newest-first memories by month", () => {
  const m = (id, visitDate) => ({ id, visitDate });
  const groups = byMonth([m("a", "2026-11-10"), m("b", "2026-11-02"), m("c", "2026-10-30"), m("d", "2025-11-01")]);
  assert.deepEqual(groups.map((g) => [g.month, g.items.length]), [["2026-11", 2], ["2026-10", 1], ["2025-11", 1]]);
  const now = new Date("2026-11-12T12:00:00");
  assert.equal(monthName("2026-11", now), "November");
  assert.equal(monthName("2025-11", now), "November 2025");
  assert.equal(factDate("2026-11-03", now), "Nov 3");
  assert.equal(factDate("2025-11-03", now), "Nov 3, 2025");
  assert.equal(shortDay("2026-11-12", now), "Thu, Nov 12");
  assert.equal(longDay("2026-11-12", now), "Thursday, Nov 12");
});

test("toggleName adds and removes companions in the stored text", () => {
  assert.equal(toggleName("", "Sam"), "Sam");
  assert.equal(toggleName("Sam", "Alex"), "Sam, Alex");
  assert.equal(toggleName("Sam, Alex", "sam"), "Alex");
  assert.equal(hasName("Sam, Alex", "alex"), true);
  assert.equal(hasName("", "Sam"), false);
});

test("visitFacts puts the day, the verdict and who with in one line", () => {
  assert.equal(visitFacts({ rating: 5, with: "Sam, Priya" }, "Dec 12"), "Dec 12, loved it, with Sam and Priya");
  assert.equal(visitFacts({ rating: 0, with: "" }, "Nov 2"), "Nov 2");
});
