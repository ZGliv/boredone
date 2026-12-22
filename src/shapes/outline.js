// A place's real outline, read from the same map tiles the map draws: the
// building under its point, or the park it is. Pure: no React, no network.
//
// An outline is a list of rings of [x, y] metres from the place's own point,
// x east and y south, so it can be drawn straight into an SVG.
// Packed (in public/albums) it is a string: rings split by "|", each a run of
// half-metre steps "x,y,dx,dy,dx,dy…".
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

const TILE_ZOOM = 14;
const GROUNDS = new Set(["park", "garden", "zoo", "beach", "nature_reserve", "cemetery", "viewpoint", "golf_course", "miniature_golf", "playground", "theme_park", "amusement_park"]);
const GROUND_LAND = new Set(["zoo", "theme_park", "cemetery", "stadium", "pitch", "playground", "park", "attraction", "recreation_ground", "miniature_golf"]);
const GROUND_COVER = new Set(["park", "garden", "golf_course", "beach", "village_green", "recreation_ground"]);
// One room of a bigger house, more often than not.
const SMALL = new Set(["restaurant", "cafe", "bar", "pub", "bakery", "ice_cream", "books", "brewery", "winery"]);
// Pins in the middle of a field or a yard, not on a roof.
const WIDE = new Set(["sports_venue", "museum", "market"]);
const NEAR = 22; // metres a pin may miss its building by
const NAMED = 150; // and a thing the map gives the place's own name
// A glasshouse filed under parks is its own building, not the park around it;
// so is an aquarium filed under zoos.
const indoors = (name, category) => (["park", "garden"].includes(category) && /\b(conservatory|glasshouse|greenhouse)( of [^,]+)?$/i.test(name)) || (category === "zoo" && /aquari/i.test(name) && !/\bzoo/i.test(name));
const GRAND = /\b(palace|castle|fortress|citadel|kremlin)( of .+)?$|^(ch[aâ]teau|castillo|castello|acropolis) |^fort \S+$/i;
const ROOFED = /\b(tower|pavilion|fort|fortress|gate|cathedral|church|chapel|mosque|temple|palace|castle|house|hall|building|mansion|cent(er|re)|station)\b/i;
// A square is its paving and a bridge its deck, never a house beside it.
const SQUARE = /(\b(square|plaza|piazza|circus)|platz|plein)$|^(place|plaza|pla[cç]a|piazza|pra[cç]a|largo|campo) /i, BRIDGE = /(\bbridge|brücke|brug|\bmost)$|^(old bridge|pont|ponte|puente) /i;

export function tileOf(place, z = TILE_ZOOM) {
  const n = 2 ** z, lat = (place.lat * Math.PI) / 180;
  return { z, x: Math.floor(((place.lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n) };
}
export const readTile = (buffer) => new VectorTile(new PbfReader(buffer));

// Tile units to metres from the place.
function toMetres(place, { z, x, y }, extent) {
  const n = 2 ** z, lat = (place.lat * Math.PI) / 180, size = (40075016.686 * Math.cos(lat)) / n;
  const px = ((place.lng + 180) / 360) * n - x, py = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n - y;
  return (p) => [(p.x / extent - px) * size, (p.y / extent - py) * size];
}
// Positive for an outer ring, negative for a courtyard.
export const area = (ring) => ring.reduce((sum, [x, y], i) => { const [a, b] = ring[(i || ring.length) - 1]; return sum + (a * y - x * b); }, 0) / 2;
export const inRing = ([px, py], ring) => {
  let inside = false;
  ring.forEach(([x, y], i) => { const [a, b] = ring[(i || ring.length) - 1]; if ((b > py) !== (y > py) && px < ((x - a) * (py - b)) / (y - b) + a) inside = !inside; });
  return inside;
};
function edgeDistance(ring) {
  let best = Infinity;
  ring.forEach(([x, y], i) => {
    const [a, b] = ring[(i || ring.length) - 1], dx = x - a, dy = y - b, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(a * dx + b * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(a + t * dx, b + t * dy));
  });
  return best;
}

// A tile serves every place on it, so each layer is taken apart once.
const once = (read) => { const kept = new WeakMap(); return (tile, layerName) => { if (!kept.has(tile)) kept.set(tile, {}); return (kept.get(tile)[layerName] ??= read(tile.layers[layerName] || { length: 0 })); }; };
// The things a layer draws: {number, about, rings, w, e, n, s} in tile units.
// Pieces under one OpenStreetMap number are one thing, and the map's labels
// carry the same number. Buildings ending in 0 may be a bundle of many under
// the number of one of them, so there each piece stands for itself.
const numberOf = (feature) => (feature.id % 10 === 1 ? 0 : Math.floor(feature.id / 10));
const drawn = once((layer) => {
  const found = [], byNumber = new Map();
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i), number = numberOf(feature), bundle = feature.id % 10 === 0;
    if (feature.type !== 3) continue;
    let thing = bundle ? null : byNumber.get(number);
    for (const raw of feature.loadGeometry()) {
      const ring = raw.slice(0, -1), size = ring.length > 2 ? area(ring.map((p) => [p.x, p.y])) : 0;
      if (!size || (size < 0 && !thing)) continue;
      if (size > 0 && (bundle || !thing)) {
        thing = { number, bundle, about: feature.properties, rings: [], w: Infinity, e: -Infinity, n: Infinity, s: -Infinity };
        found.push(thing);
        if (!bundle) byNumber.set(number, thing);
      }
      thing.rings.push(ring);
      for (const p of ring) { thing.w = Math.min(thing.w, p.x); thing.e = Math.max(thing.e, p.x); thing.n = Math.min(thing.n, p.y); thing.s = Math.max(thing.s, p.y); }
    }
  }
  return found;
});
// Those near a place, in metres: {rings, away, size, cut}. cut: runs off the tile.
function things(tile, layerName, place, at, keep = () => true, reach = NAMED) {
  const { extent } = tile.layers[layerName] || {}, metres = extent && toMetres(place, at, extent);
  return drawn(tile, layerName).filter((d) => {
    if (!keep(d.about, d.number)) return false;
    const [w, n] = metres({ x: d.w, y: d.n }), [e, s] = metres({ x: d.e, y: d.s });
    return Math.hypot(Math.max(0, w, -e), Math.max(0, n, -s)) <= reach;
  }).map((d) => {
    const rings = d.rings.map((ring) => ring.map(metres)), outers = rings.filter((ring) => area(ring) > 0);
    return { number: d.number, bundle: d.bundle, layer: layerName, about: d.about, rings, size: rings.reduce((sum, ring) => sum + area(ring), 0), cut: d.w < 0 || d.n < 0 || d.e > extent || d.s > extent,
      away: Math.min(...outers.map((ring) => (inRing([0, 0], ring) ? 0 : edgeDistance(ring)))) };
  });
}
const byNearest = (a, b) => a.away - b.away || a.size - b.size;
const nearest = (list, reach) => list.filter((s) => s.away <= reach).sort(byNearest)[0] || null;
const holds = (thing, p) => thing.rings.some((ring) => area(ring) > 0 && inRing(p, ring));

// Names, compared by their words in any language the map has. KINDS say what
// a place is, not which: "The Louvre museum" is the map's "Louvre".
const LETTERS = { œ: "oe", æ: "ae", ø: "o", ß: "ss", ł: "l", ı: "i" };
const FILLERS = new Set("the a an of and at in de du des del della di da do dos das la le les l el los las der die den d st".split(" "));
const KINDS = new Set("museum musee museo museu gallery church cathedral basilica chapel abbey mosque temple synagogue shrine palace palais palazzo palacio castle chateau fort park parc parque garden gardens jardin cemetery market theatre theater zoo beach".split(" "));
const wordsOf = (name) => [...new Set(name.toLowerCase().replace(/\(.*?\)/g, "").replace(/[œæøßłı]/g, (c) => LETTERS[c]).normalize("NFD").replace(/\p{M}/gu, "").replace(/['’]s\b/g, "s").split(/[^\p{L}\p{N}]+/u))].filter((w) => w && !FILLERS.has(w));
const within = (a, b) => a.every((w) => b.includes(w)), equal = (a, b) => within(a, b) && within(b, a);
// 2 the same name, 1 the same but for the kind, 0 not the same but sharing a
// word that tells, -1 nothing shared.
function alike(x, y) {
  if (!x.length || !y.length) return -1;
  if (equal(x, y)) return 2;
  const [xn, yn] = [x, y].map((words) => words.filter((w) => !KINDS.has(w))), [xk, yk] = [x, y].map((words) => words.filter((w) => KINDS.has(w)));
  if (xn.length && equal(xn, yn) && (within(xk, yk) || within(yk, xk))) return 1;
  return xn.some((w) => yn.includes(w)) ? 0 : -1;
}
// A stop, a hotel or a car park named after the place is not the place.
const NOT_IT = new Set(["railway", "bus", "entrance", "parking", "bicycle_parking", "bicycle_rental", "lodging", "post", "fuel", "information", "gate", "toilets", "atm", "bank", "aerialway", "ferry_terminal"]);
const labels = once((layer) => {
  const found = [];
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i), about = feature.properties;
    if (!(about.name || about.name_en) || NOT_IT.has(about.class)) continue;
    const names = [...new Set(Object.keys(about).filter((k) => k.startsWith("name")).map((k) => about[k]))].map(wordsOf);
    found.push({ number: numberOf(feature), about, names, words: new Set(names.flat()), point: feature.type === 1 && feature.loadGeometry()[0][0] });
  }
  return found;
});
// Every label of the tile with how well it fits the place's name.
function labelsFor(tile, name) {
  const words = wordsOf(name);
  return ["park", "poi"].flatMap((layerName) => labels(tile, layerName)).map((label) => ({ ...label, fit: words.some((w) => label.words.has(w)) ? Math.max(...label.names.map((other) => alike(words, other))) : -1 }))
    // A firm's name on a building says little: "One PPG Place" is a hint, no more.
    .filter((label) => label.about.class !== "office" || label.fit >= 0).map((label) => (label.about.class === "office" ? { ...label, fit: 0 } : label));
}

// What the place is in its own tile, or null.
function thingIn(tile, at, place, category = "") {
  const name = (place.name || place.n || "").trim(), roofed = indoors(name, category), outdoors = GROUNDS.has(category) && !roofed, small = SMALL.has(category);
  const metres = toMetres(place, at, 4096), signs = labelsFor(tile, name).map((l) => ({ ...l, at: l.point && metres(l.point) }));
  // How well the map's own name for a thing fits the place's; undefined when it has none.
  const fitOf = (s) => { const own = signs.filter((l) => l.number && l.number === s.number && (!s.bundle || !l.at || holds(s, l.at))); return own.length ? Math.max(...own.map((l) => l.fit)) : undefined; };
  const take = (layerName, keep) => things(tile, layerName, place, at, keep).map((s) => ({ ...s, ground: layerName !== "building", fit: fitOf(s) }));
  const buildings = take("building").filter((s) => s.size > 12);
  const grounds = roofed ? [] : [...take("park"), ...take("landcover"), ...take("landuse")].filter((s) => s.fit > 0 || s.layer === "park" || GROUND_COVER.has(s.about.subclass) || GROUND_LAND.has(s.about.class));
  const floors = take("transportation", (p) => ["bridge", "pier"].includes(p.class) || p.subclass === "pedestrian");

  // The map often draws a dome or a wing apart from its building: the building
  // is the largest around it. Not one with a name of its own, though, nor the
  // whole block for a cafe on its corner.
  const inside = ({ rings: [ring] }, s) => { const x = ring.reduce((n, p) => n + p[0], 0) / ring.length, y = ring.reduce((n, p) => n + p[1], 0) / ring.length; return ring.filter((p) => holds(s, [p[0] + (x - p[0]) / 8, p[1] + (y - p[1]) / 8])).length * 2 > ring.length; };
  const whole = (part) => part && (buildings.filter((s) => s.fit !== -1 && s.size > part.size && !(small && s.size > 3000) && inside(part, s)).sort((a, b) => b.size - a.size)[0] || part);

  // First what the map itself calls by this name.
  const order = outdoors ? [grounds, floors, buildings] : small ? [buildings] : [buildings, grounds, floors];
  const called = order.flatMap((list, rank) => list.map((s) => ({ s, rank }))).filter(({ s }) => s.fit === 2 || (s.fit === 1 && s.ground === outdoors && category !== "viewpoint")).sort((a, b) => b.s.fit - a.s.fit || a.rank - b.rank || byNearest(a.s, b.s))[0];
  if (called) return (called.s.ground ? called.s : whole(called.s));

  // A palace is not one of its huts.
  const hut = (s) => s && !(s.size < 400 && ["landmark", "historic_house"].includes(category) && GRAND.test(name)) && s;
  const buildingAt = (point) => { const over = buildings.filter((s) => holds(s, point)).sort((a, b) => a.size - b.size); return hut(whole(over.find((s) => s.fit !== -1) || over[0])); };
  const here = buildingAt([0, 0]);
  // A square is its paving, or the lawn in its middle; a bridge is its deck.
  const paved = ["landmark", "neighborhood"].includes(category) && (BRIDGE.test(name) ? "bridge" : SQUARE.test(name) ? "path" : "");
  if (paved) { const hit = nearest(floors.filter((s) => s.about.class === paved), paved === "bridge" ? 45 : NEAR) || (paved === "path" && nearest(grounds.filter((s) => s.size < 5e4), 0)); if (hit) return { ...hit, rings: hit.rings.filter((ring) => area(ring) > -hit.size / 2) }; }
  if (!outdoors || category === "viewpoint") {
    const labelled = signs.filter((l) => l.fit > 0 && l.at && Math.hypot(...l.at) <= (small ? 60 : NAMED) && l.about.class !== "park").sort((a, b) => b.fit - a.fit || Math.hypot(...a.at) - Math.hypot(...b.at));
    for (const label of labelled) {
      const hit = buildingAt(label.at);
      if (hit?.away <= 60) return label.number && here?.size > hit.size ? here : hit;
    }
  }
  if (category === "neighborhood" || paved) return null;

  const building = () => {
    if (here) return here;
    // A landmark is as often a statue or a crossing: a building beside its pin
    // is not it, unless the map's name says so or it is a tower or a fort and
    // nothing else is near.
    const landmark = category === "landmark", alone = ROOFED.test(name) && buildings.filter((s) => s.away < 45).length === 1;
    const part = nearest(buildings.filter((s) => (landmark ? s.fit >= 0 || s.away < (alone ? NEAR : 5) : s.fit !== -1)), landmark || WIDE.has(category) ? 45 : NEAR);
    return hut(whole(part));
  };
  const ground = () => {
    // A big ground with another name is what the place lies in, and a pitch or
    // a playground is a corner of it.
    const around = grounds.filter((s) => !["pitch", "playground"].includes(s.about.class)), own = around.filter((s) => s.fit !== -1), reach = outdoors ? 40 : 0;
    // The ground under the pin first: map and list may spell its name apart.
    const groundAt = (far) => nearest(own, far) || (category === "park" && nearest(around.filter((s) => s.size < 2e5), far));
    const hit = category === "zoo" ? nearest(around.filter((s) => s.about.class === "zoo"), NAMED) || nearest(own, reach) : groundAt(0) || groundAt(reach);
    // A forest is not the shape of the lookout or the cafe inside it.
    if (!hit || (category === "viewpoint" && !(hit.fit >= 0))) return null;
    return { ...hit, most: category === "viewpoint" ? 1e6 : outdoors ? 3e8 : WIDE.has(category) || category === "landmark" ? 2e5 : 2e4 };
  };
  return outdoors ? ground() || (category === "zoo" ? building() : null) : building() || ground();
}

const tilesAround = ({ z, x, y }) => [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ z, x: x + dx, y: y + dy }))).filter((t) => t.x !== x || t.y !== y);
// A building that runs off its tile, joined with its other pieces from the
// tiles around. Pieces overlap a little, so fill them "nonzero".
function joinPieces(hit, tiles, place) {
  const rings = [...hit.rings], outers = rings.filter((ring) => area(ring) > 0);
  let left = tiles.flatMap(({ tile, at }) => things(tile, hit.layer, place, at, undefined, Infinity)).filter((s) => s.cut), size = hit.size;
  for (let grew = true; grew;) {
    grew = false;
    for (const shape of left) if (hit.ground || !hit.bundle ? shape.number === hit.number : outers.some((ring) => ring.some((p) => inRing(p, shape.rings[0])) || shape.rings[0].some((p) => inRing(p, ring)))) {
      outers.push(shape.rings[0]); rings.push(...shape.rings); size += shape.size; left = left.filter((s) => s !== shape); grew = true; break;
    }
  }
  return { ...hit, rings, size };
}

const joined = async (hit, at, place, getTile) => joinPieces(hit, (await Promise.all(tilesAround(at).map(async (t) => ({ at: t, tile: await getTile(t) })))).filter((t) => t.tile), place);

// The whole job for one place. getTile({z,x,y}) resolves to a readTile() or null.
async function findThing(place, category, getTile) {
  const at = tileOf(place), tile = await getTile(at), hit = tile && thingIn(tile, at, place, category);
  if (!hit?.cut) return hit;
  // It runs off the tile. A ground is whole further out under the same number;
  // failing that, and for a building, its other pieces are in the tiles around.
  let last = hit, from = at;
  for (let z = TILE_ZOOM - 1; hit.ground && z >= 10; z--) {
    const out = tileOf(place, z), far = await getTile(out), same = far && things(far, hit.layer, place, out, (_, number) => number === hit.number, Infinity)[0];
    if (!same) break;
    last = { ...hit, ...same }; from = out;
    if (!same.cut) return last;
  }
  return joined(last, from, place, getTile);
}
export async function findOutline(place, category, getTile) {
  const hit = await findThing(place, category, getTile);
  return hit && !(hit.size > hit.most) ? tidy(hit) : null;
}

// Drop points that say nothing (Douglas-Peucker), so a park is not 400 points.
function simplify(ring, tolerance) {
  const far = ring.reduce((best, p, i) => (Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]) > Math.hypot(ring[best][0] - ring[0][0], ring[best][1] - ring[0][1]) ? i : best), 0);
  const run = (points) => {
    const [a, b] = [points[0], points.at(-1)], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    let worst = 0, at = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const d = len ? Math.abs((points[i][0] - a[0]) * dy - (points[i][1] - a[1]) * dx) / len : Math.hypot(points[i][0] - a[0], points[i][1] - a[1]);
      if (d > worst) { worst = d; at = i; }
    }
    return worst > tolerance ? [...run(points.slice(0, at + 1)).slice(0, -1), ...run(points.slice(at))] : [a, b];
  };
  return [...run(ring.slice(0, far + 1)).slice(0, -1), ...run([...ring.slice(far), ring[0]]).slice(0, -1)];
}
function tidy({ rings, size }) {
  const reach = Math.sqrt(size), tolerance = Math.max(0.5, reach / 130);
  return [...rings].sort((a, b) => Math.abs(area(b)) - Math.abs(area(a))).filter((ring) => Math.abs(area(ring)) > size / 90).slice(0, 24).map((ring) => simplify(ring, tolerance)).filter((ring) => ring.length > 2);
}

export function packOutline(rings) {
  return rings.map((ring) => { let last = [0, 0]; return ring.map(([x, y]) => { const now = [Math.round(x * 2), Math.round(y * 2)], step = [now[0] - last[0], now[1] - last[1]]; last = now; return step; }).flat().join(","); }).join("|");
}
export function unpackOutline(text) {
  if (!text) return null;
  return text.split("|").map((run) => { const n = run.split(",").map(Number), ring = []; let x = 0, y = 0; for (let i = 0; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; ring.push([x / 2, y / 2]); } return ring; });
}

// District names in a tile, as the map would label them, in Latin letters.
export function districtsIn(tile, at) {
  const layer = tile.layers.place, found = [];
  if (!layer) return found;
  const n = 2 ** at.z;
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i), kind = f.properties.class;
    if (!["suburb", "quarter", "neighbourhood"].includes(kind)) continue;
    const [[p]] = f.loadGeometry(), name = ["name_en", "name:latin", "name_int", "name"].map((k) => f.properties[k]).find((text) => /\p{Script=Latin}/u.test(text || ""));
    if (!name) continue;
    const mercY = Math.PI * (1 - (2 * (at.y + p.y / layer.extent)) / n);
    found.push({ name, kind, lng: ((at.x + p.x / layer.extent) / n) * 360 - 180, lat: (Math.atan(Math.sinh(mercY)) * 180) / Math.PI });
  }
  return found;
}

// The rivers in a tile and the edge of any sea, as lines of [lng, lat]. Canals
// are left out: in Amsterdam they run through the districts.
export function riversIn(tile, at) {
  const n = 2 ** at.z, lines = [];
  const take = (name, keep) => {
    const layer = tile.layers[name];
    for (let i = 0; i < (layer?.length || 0); i++) {
      const f = layer.feature(i);
      if (!keep(f.properties)) continue;
      for (const line of f.loadGeometry()) lines.push(line.map((p) => [((at.x + p.x / layer.extent) / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (at.y + p.y / layer.extent)) / n))) * 180) / Math.PI]));
    }
  };
  take("waterway", (p) => p.class === "river" && p.brunnel !== "tunnel");
  take("water", (p) => p.class === "ocean");
  return lines;
}
// Whether any of those lines lies between two places.
export function acrossWater(a, b, lines) {
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const from = [a.lng, a.lat], to = [b.lng, b.lat];
  return lines.some((line) => line.some((q, i) => i > 0 && side(from, to, line[i - 1]) * side(from, to, q) < 0 && side(line[i - 1], q, from) * side(line[i - 1], q, to) < 0));
}
