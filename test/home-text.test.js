import test from "node:test";
import assert from "node:assert/strict";
import { awayText, nextWhy, shorten, usesMiles } from "../src/map/homeText.js";

const at = (id, lat, extra = {}) => ({ id, name: id, category: "bar", lat, lng: -80, line: "", ...extra });

test("distances finish the sentence, in miles where the road signs are", () => {
  const mi = (n) => awayText(n * 1.609344, true);
  assert.deepEqual([0.01, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 3, 14.4].map(mi), ["100 feet", "500 feet", "a quarter mile", "half a mile", "three quarters of a mile", "a mile", "1.5 miles", "3 miles", "14 miles"]);
  assert.equal(awayText(0.55), "550 m");
  assert.equal(awayText(3), "3 km");
  assert.equal(awayText(NaN, true), "");
  assert.equal(usesMiles({ detail: "Ohio, US" }, []), true);
  assert.equal(usesMiles({ detail: "Lisbon, PT" }, []), false);
});

test("why it is next: near somewhere you have been, then near you, then its own reason, then what it is", () => {
  const next = at("next", 40), near = at("Primanti Brothers", 40.0072), far = at("far", 41), been = new Map([["Primanti Brothers", {}], ["far", {}]]);
  const say = (row, visits = new Map()) => nextWhy({ stamp: next, why: "", km: null, ...row }, { stamps: [next, near, far], visits, miles: true });
  assert.equal(say({ km: 3, why: "You saved this one" }, been), "Half a mile from Primanti Brothers");
  assert.equal(say({ km: 1.6, why: "You saved this one" }, new Map([["far", {}]])), "A mile from you");
  assert.equal(say({ why: "You saved this one" }), "You saved this one");
  assert.equal(say({ stamp: { ...next, line: "Craft ales brewed on site." } }), "Craft ales brewed on site.");
  assert.equal(say({}), "Bar");
  assert.equal(say({ km: 3, part: "3 left in Strip District" }, been), "3 left in Strip District");
  // What was just said of another is not said again.
  const row = { part: "3 left in Strip District", stamp: { ...next, line: "Craft ales." } };
  assert.equal(nextWhy({ km: null, why: "", ...row }, { stamps: [next, near, far], visits: been, miles: true, said: ["3 left in Strip District", "Half a mile from Primanti Brothers"] }), "Craft ales.");
  // A plan is the reason, wherever else you have been.
  assert.equal(say({ km: 3, planned: true }, been), "You planned this one");
});

test("a long description is cut at a word", () => {
  assert.equal(shorten("Short."), "Short.");
  assert.equal(shorten("A museum of glass, steel and rivers", 18), "A museum of glass…");
});

