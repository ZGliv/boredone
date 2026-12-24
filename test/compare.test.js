import test from "node:test";
import assert from "node:assert/strict";
import { answer, start } from "../src/album/compare.js";

// Asks until it is settled, always answering as someone would whose own order
// puts the new place before the one at `mine`.
function settle(list, mine, kind) {
  let state = start(list, kind), asked = [];
  while (state.at == null) {
    assert.ok(state.ask >= 0 && state.ask < list.length && !asked.includes(state.ask));
    asked.push(state.ask);
    state = answer(state, state.ask < mine ? "old" : "new");
  }
  return { at: state.at, asked };
}
const alike = (n) => Array.from({ length: n }, () => ({ kind: "cafe" }));

test("nothing to compare with settles at once", () => {
  assert.equal(start([]).at, 0);
  assert.equal(start([]).ask, null);
});

test("each answer halves what is left, and every spot can be reached", () => {
  for (const [n, most] of [[1, 1], [2, 2], [7, 3], [15, 4], [40, 6]]) {
    for (let mine = 0; mine <= n; mine++) {
      const { at, asked } = settle(alike(n), mine);
      assert.equal(at, mine, `${mine} of ${n}`);
      assert.ok(asked.length <= most, `${asked.length} questions for ${n}`);
    }
  }
});

test("too close to call is right below the one shown, and ends it", () => {
  const first = start(alike(7));
  assert.equal(first.ask, 3);
  assert.equal(answer(first, "close").at, 4);
  assert.equal(answer(answer(first, "new"), "close").at, 2);
});

test("one of the same kind is asked about when it is nearly in the middle", () => {
  const list = ["bar", "cafe", "bar", "bar", "bar", "cafe", "bar", "bar", "cafe"].map((kind) => ({ kind }));
  assert.equal(start(list).ask, 4);
  assert.equal(start(list, "cafe").ask, 5);
  assert.equal(start(list, "museum").ask, 4); // none of its kind
  assert.equal(start([{ kind: "cafe" }, ...list.slice(2, 5), { kind: "bar" }], "cafe").ask, 2); // too far off
  for (let mine = 0; mine <= list.length; mine++) assert.equal(settle(list, mine, "cafe").at, mine);
});
