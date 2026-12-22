import test from "node:test";
import assert from "node:assert/strict";
import { awayText, longestWord, nextWhy, shorten, usesMiles } from "../src/map/homeText.js";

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
  assert.equal(say({ km: 3, why: "You saved this one" }, been), "Next: half a mile from Primanti Brothers");
  assert.equal(say({ km: 1.6, why: "You saved this one" }, new Map([["far", {}]])), "Next: a mile from you");
  assert.equal(say({ why: "You saved this one" }), "Next: you saved this one");
  assert.equal(say({ stamp: { ...next, line: "Craft ales brewed on site." } }), "Next: Craft ales brewed on site.");
  assert.equal(say({}), "Next: bar");
  // A plan is the reason, wherever else you have been.
  assert.equal(say({ km: 3, planned: true }, been), "Next: you planned this one");
});

test("a long description is cut at a word", () => {
  assert.equal(shorten("Short."), "Short.");
  assert.equal(shorten("A museum of glass, steel and rivers", 18), "A museum of glass…");
});

test("a name is set by its longest word; scripts without spaces may break anywhere", () => {
  assert.deepEqual(["Gyeongbokgung", "Le Vieux Bassin", "Aix-en-Provence", "東京国立博物館", ""].map(longestWord), [13, 6, 8, 1, 1]);
});
