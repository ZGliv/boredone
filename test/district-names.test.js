import test from "node:test";
import assert from "node:assert/strict";
import { acrossWater, districtsIn } from "../scripts/albums/tiles.js";

const AT = { z: 14, x: 8192, y: 8192 };
const label = (id, about) => ({ id, type: 1, properties: about });
const tile = ({ place }) => ({ layers: { place: { length: place.length, extent: 4096, feature: (i) => ({ ...place[i], loadGeometry: () => [[{ x: 2048, y: 2048 }]] }) } } });

test("districts are named in Latin letters, or not at all", () => {
  const names = districtsIn(tile({ place: [
    label(1, { class: "suburb", name: "东城区", name_en: "Dongcheng" }), label(11, { class: "quarter", name: "什刹海" }), label(21, { class: "neighbourhood", name: "Shadyside" }),
    label(31, { class: "suburb", name: "朝阳", "name:latin": "Chaoyang" }), label(35, { class: "suburb", name: "Città del Vaticano", "name:latin": "Città del Vaticano", name_en: "Vatican City" }), label(41, { class: "city", name: "Beijing" }),
  ] }), AT).map((d) => d.name);
  assert.deepEqual(names, ["Dongcheng", "Shadyside", "Chaoyang", "Vatican City"]);
});

test("a district across the river is told from one on this side", () => {
  const river = [[[11.24, 43.768], [11.26, 43.7675]]], duomo = { lng: 11.256, lat: 43.7731 };
  assert.equal(acrossWater(duomo, { lng: 11.25, lat: 43.765 }, river), true);
  assert.equal(acrossWater(duomo, { lng: 11.25, lat: 43.775 }, river), false);
  assert.equal(acrossWater(duomo, { lng: 11.3, lat: 43.765 }, river), false);
});
