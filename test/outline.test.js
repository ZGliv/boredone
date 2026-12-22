import test from "node:test";
import assert from "node:assert/strict";
import { acrossWater, area, districtsIn, findOutline, packOutline, unpackOutline } from "../src/shapes/outline.js";

// Small made-up map tiles, laid out in metres from a pin in the middle of one.
const UNIT = 40075016.686 / 2 ** 14 / 4096, HOME = { z: 14, x: 8192, y: 8192 }, PIN = { lat: -0.010986328, lng: 0.010986328 };
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
const yard = (...a) => box(...a).reverse();
const shape = (id, about, ...rings) => ({ id, type: 3, properties: about, rings });
const label = (id, about, x = 0, y = 0) => ({ id, type: 1, properties: about, rings: [[[x, y]]] });
// The same metres on a tile dx, dy away, or further out.
function tile(layers, { z = 14, x = 8192, y = 8192 } = {}) {
  const k = 2 ** (14 - z), at = ([mx, my]) => ({ x: Math.round((mx / UNIT + 2048 - (x * k - HOME.x) * 4096) / k), y: Math.round((my / UNIT + 2048 - (y * k - HOME.y) * 4096) / k) });
  return { layers: Object.fromEntries(Object.entries(layers).map(([name, list]) => [name, { length: list.length, extent: 4096, feature: (i) => ({ ...list[i], loadGeometry: () => list[i].rings.map((ring) => ring.map(at)) }) }])) };
}
const find = (name, category, layers, others = {}) => findOutline({ ...PIN, name }, category, async ({ z, x, y }) => (z === 14 && x === HOME.x && y === HOME.y ? tile(layers) : others[`${z}/${x}/${y}`] || null));
const span = (rings) => { const p = rings.flat(); return [0, 1].map((k) => Math.round(Math.max(...p.map((q) => q[k])) - Math.min(...p.map((q) => q[k])))); };
const near = (rings, w, h) => { assert.ok(rings, "an outline"); const [a, b] = span(rings); assert.ok(Math.abs(a - w) <= 2 && Math.abs(b - h) <= 2, `${a}x${b}, not ${w}x${h}`); };

test("a dome drawn apart gives its whole building, unless that has another name", async () => {
  const dome = shape(12, {}, box(-10, -10, 20, 20)), house = shape(22, { hide_3d: true }, box(-60, -40, 120, 80));
  near(await find("City Hall", "landmark", { building: [dome, house] }), 120, 80);
  near(await find("City Hall", "landmark", { building: [dome, house], poi: [label(22, { class: "shop", name: "Grand Arcade" }, 40, 0)] }), 20, 20);
});

test("a cafe in the corner of a block does not take the block", async () => {
  const room = shape(12, {}, box(-8, -8, 16, 16)), block = shape(22, {}, box(-20, -20, 200, 150));
  near(await find("Corner Cafe", "cafe", { building: [room, block] }), 16, 16);
});

test("the thing the map calls by the place's name comes first, in any language", async () => {
  const hut = shape(12, {}, box(-5, -5, 10, 10)), palace = shape(32, {}, box(30, -50, 100, 90));
  near(await find("Royal Palace", "landmark", { building: [hut, palace], poi: [label(32, { class: "castle", name: "Palacio Real", name_en: "Royal Palace" }, 80, 0)] }), 100, 90);
});

test("a park is not its playground, and not the building beside it", async () => {
  const park = shape(12, { class: "park" }, box(-300, -200, 600, 400)), play = shape(22, { class: "playground" }, box(-15, -15, 30, 30));
  near(await find("Green Park", "park", { park: [park], landuse: [play], building: [shape(32, {}, box(-6, -6, 12, 12))] }), 600, 400);
  // The map spells the park another way, and has a nameless lawn beside it.
  near(await find("Mariyinsky Park", "park", { park: [shape(12, { class: "park" }, box(-150, -100, 300, 200))], landcover: [shape(42, { class: "grass", subclass: "park" }, box(20, 0, 30, 30))], poi: [label(12, { class: "park", name: "Mariinsky Park" })] }), 300, 200);
  assert.equal(await find("Green Park", "park", { building: [shape(32, {}, box(-6, -6, 12, 12))] }), null);
});

test("a statue is not the house next to it, a palace not one of its huts, a bridge not a shop", async () => {
  assert.equal(await find("Statue of a Poet", "landmark", { building: [shape(12, {}, box(9, -10, 20, 20))] }), null);
  assert.equal(await find("Topkapi Palace", "landmark", { building: [shape(12, {}, box(-9, -9, 18, 18))] }), null);
  assert.equal(await find("Old Bridge", "landmark", { building: [shape(12, {}, box(-9, -9, 18, 18))] }), null);
  near(await find("Old Bridge", "landmark", { building: [shape(12, {}, box(-9, -9, 18, 18))], transportation: [shape(22, { class: "bridge" }, box(-60, -8, 120, 16))] }), 120, 16);
});

test("a square is its paving", async () => {
  const paving = shape(22, { class: "path", subclass: "pedestrian" }, box(-50, -40, 100, 80));
  near(await find("Market Square", "landmark", { building: [shape(12, {}, box(5, 5, 20, 20))], transportation: [paving] }), 100, 80);
});

test("same-height buildings bundled under one number stay apart", async () => {
  near(await find("Joe's", "restaurant", { building: [shape(120, {}, box(-10, -10, 20, 20), box(100, 0, 30, 30), box(300, 0, 30, 30))] }), 20, 20);
});

test("a courtyard stays open", async () => {
  const rings = await find("Old College", "landmark", { building: [shape(12, {}, box(-50, -50, 100, 100), yard(-20, -20, 40, 40))] });
  assert.deepEqual(rings.map((ring) => Math.sign(area(ring))), [1, -1]);
});

test("what runs off its tile is made whole: a park from further out, a building from next door", async () => {
  const EDGE = 2048 * UNIT, park = shape(12, { class: "park" }, box(-100, -100, EDGE + 700, 200)), cut = shape(12, { class: "park" }, box(-100, -100, EDGE + 120, 200));
  near(await find("Long Park", "park", { park: [cut] }, { "13/4096/4096": tile({ park: [park] }, { z: 13, x: 4096, y: 4096 }) }), EDGE + 700, 200);
  const west = shape(22, {}, box(-20, -20, EDGE + 40, 40)), east = shape(22, {}, box(EDGE - 20, -20, 300, 40));
  near(await find("Long Hall", "landmark", { building: [west] }, { "14/8193/8192": tile({ building: [east] }, { x: 8193 }) }), EDGE + 300, 40);
});

test("an outline survives packing to half a metre", () => {
  const rings = [[[0, 0], [10.5, 0], [10.5, 8]], [[2, 2], [2, 4], [4, 4]]];
  assert.deepEqual(unpackOutline(packOutline(rings)), rings);
  assert.equal(unpackOutline(""), null);
});

test("districts are named in Latin letters, or not at all", () => {
  const names = districtsIn(tile({ place: [
    label(1, { class: "suburb", name: "东城区", name_en: "Dongcheng" }), label(11, { class: "quarter", name: "什刹海" }), label(21, { class: "neighbourhood", name: "Shadyside" }),
    label(31, { class: "suburb", name: "朝阳", "name:latin": "Chaoyang" }), label(35, { class: "suburb", name: "Città del Vaticano", "name:latin": "Città del Vaticano", name_en: "Vatican City" }), label(41, { class: "city", name: "Beijing" }),
  ] }), HOME).map((d) => d.name);
  assert.deepEqual(names, ["Dongcheng", "Shadyside", "Chaoyang", "Vatican City"]);
});

test("a district across the river is told from one on this side", () => {
  const river = [[[11.24, 43.768], [11.26, 43.7675]]], duomo = { lng: 11.256, lat: 43.7731 };
  assert.equal(acrossWater(duomo, { lng: 11.25, lat: 43.765 }, river), true);
  assert.equal(acrossWater(duomo, { lng: 11.25, lat: 43.775 }, river), false);
  assert.equal(acrossWater(duomo, { lng: 11.3, lat: 43.765 }, river), false);
});
