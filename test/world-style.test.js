import test from 'node:test';
import assert from 'node:assert/strict';
import {worldStyle, MAP_COLORS} from '../src/worldStyle.js';

const colors = value => typeof value === 'string' ? (value.match(/#[0-9a-f]{6}\b/gi) || []) : Array.isArray(value) ? value.flatMap(colors) : [];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const light = hex => { const [r, g, b] = rgb(hex).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
test('the map is a light one: pale land, blue-green water, green parks, readable names', () => {
  const style = worldStyle();
  for (const name of ['night', 'land', 'park', 'water', 'building', 'road', 'major', 'minor']) assert.ok(light(MAP_COLORS[name]) > 0.5, `${name} is pale`);
  const [wr, wg, wb] = rgb(MAP_COLORS.water), [pr, pg, pb] = rgb(MAP_COLORS.park);
  assert.ok(wg > wr && wb > wr, 'water leans blue-green');
  assert.ok(pg > pr && pg > pb, 'parks lean green');
  assert.ok(contrast(MAP_COLORS.label, MAP_COLORS.night) >= 4.5, 'district names read');
  // Done and saved pins stand out from everything under them.
  for (const pin of ['#205540', '#b8542c']) for (const under of ['night', 'land', 'park', 'water']) assert.ok(contrast(pin, MAP_COLORS[under]) >= 2.8, `${pin} on ${under}`);
  assert.equal(style.layers.find(x => x.id === 'water').paint['fill-color'], MAP_COLORS.water);
  assert.equal(style.layers[0].paint['background-color'], MAP_COLORS.night);
});

test('map labels use the two bundled app faces and fetch no fonts', () => {
  const style = worldStyle();
  assert.equal(style.glyphs, undefined);
  const fonts = new Set(style.layers.filter(l => l.layout?.['text-font']).flatMap(l => l.layout['text-font']));
  assert.deepEqual([...fonts].sort(), ['Big Shoulders Display', 'Instrument Sans Variable']);
  const districts = style.layers.find(l => l.id === 'neighborhood-names');
  assert.deepEqual(districts.layout['text-font'], ['Big Shoulders Display']);
  assert.equal(districts.layout['text-transform'], 'uppercase');
});
