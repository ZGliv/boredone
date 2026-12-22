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
const GROUND_LAND = new Set(["zoo", "theme_park", "cemetery", "stadium", "pitch", "playground"]);
// Pins in the middle of a field or a plaza, not on a roof.
const WIDE = new Set(["sports_venue", "landmark", "museum", "market"]);
const NEAR = 22; // metres a pin may miss its building by
// A glasshouse filed under parks is its own building, not the park around it.
const underGlass = (name = "", category = "") => ["park", "garden"].includes(category) && /\b(conservatory|glasshouse|greenhouse)( of [^,]+)?$/i.test(name.trim());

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

// Every polygon of a layer as {rings (outer first), away, size, cut}.
function polygons(tile, layerName, place, at, keep = () => true, within = Infinity) {
  const layer = tile.layers[layerName];
  if (!layer) return [];
  const metres = toMetres(place, at, layer.extent), found = [];
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    if (feature.type !== 3 || !keep(feature.properties)) continue;
    let current = null;
    for (const raw of feature.loadGeometry()) {
      const ring = raw.slice(0, -1).map(metres), size = area(ring);
      if (ring.length < 3 || !size) continue;
      if (size > 0 || !current) {
        const cut = raw.some((p) => p.x < 0 || p.y < 0 || p.x > layer.extent || p.y > layer.extent);
        current = { rings: [ring], size: Math.abs(size), cut };
        found.push(current);
      } else current.rings.push(ring);
    }
  }
  for (const shape of found) {
    const [outer] = shape.rings, inside = inRing([0, 0], outer);
    shape.away = inside ? 0 : edgeDistance(outer);
  }
  return found.filter((shape) => shape.away <= within);
}
const nearest = (shapes, within) => shapes.filter((s) => s.away <= within).sort((a, b) => a.away - b.away || a.size - b.size)[0] || null;

// The outline in one tile, or null. {rings, ground, cut}: ground is true for
// a park or zoo, cut when it runs off this tile (try the next zoom out).
function outlineIn(tile, at, place, category = "") {
  const outdoors = GROUNDS.has(category), wide = WIDE.has(category);
  const building = () => { const hit = at.z === TILE_ZOOM && nearest(polygons(tile, "building", place, at), wide ? 45 : NEAR); return hit && hit.size > 12 ? { ...hit, ground: false } : null; };
  const ground = () => {
    const hit = nearest([...polygons(tile, "park", place, at), ...polygons(tile, "landuse", place, at, (p) => GROUND_LAND.has(p.class)),
      ...polygons(tile, "landcover", place, at, (p) => ["park", "garden", "golf_course", "beach"].includes(p.subclass))], outdoors ? 40 : 0);
    // A forest is not the shape of the lookout or the cafe inside it.
    return hit && hit.size < (category === "viewpoint" ? 2e5 : outdoors ? 3e8 : wide ? 2e5 : 2e4) ? { ...hit, ground: true } : null;
  };
  return outdoors && !underGlass(place.name || place.n, category) ? ground() || (category === "viewpoint" ? null : building()) : building() || ground();
}

// A building that runs off its tile, joined with its other pieces from the
// tiles around. Pieces overlap a little, so fill them "nonzero".
function joinPieces(hit, tiles, place) {
  const rings = [...hit.rings], outers = [hit.rings[0]];
  let left = tiles.flatMap(({ tile, at }) => polygons(tile, "building", place, at, () => true, 400)).filter((s) => s.cut);
  for (let grew = true; grew;) {
    grew = false;
    for (const shape of left) if (outers.some((ring) => ring.some((p) => inRing(p, shape.rings[0])) || shape.rings[0].some((p) => inRing(p, ring)))) {
      outers.push(shape.rings[0]); rings.push(...shape.rings); left = left.filter((s) => s !== shape); grew = true; break;
    }
  }
  return { ...hit, rings, size: outers.reduce((sum, ring) => sum + Math.abs(area(ring)), 0), cut: false };
}
const tilesAround = ({ z, x, y }) => [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ z, x: x + dx, y: y + dy }))).filter((t) => t.x !== x || t.y !== y);

// The whole job for one place. getTile({z,x,y}) resolves to a readTile() or null.
export async function findOutline(place, category, getTile) {
  for (let z = TILE_ZOOM; z >= 10; z--) {
    const at = tileOf(place, z), tile = await getTile(at), hit = tile && outlineIn(tile, at, place, category);
    if (!hit) continue;
    if (!hit.cut) return tidy(hit);
    if (!hit.ground) {
      const around = await Promise.all(tilesAround(at).map(async (t) => ({ at: t, tile: await getTile(t) })));
      return tidy(joinPieces(hit, around.filter((t) => t.tile), place));
    }
    if (z === 10) return tidy(hit);
  }
  return null;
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
  const reach = Math.sqrt(size), tolerance = Math.max(0.5, reach / 160);
  return rings.filter((ring, i) => !i || area(ring) > 0 || Math.abs(area(ring)) > size / 60).slice(0, 9).map((ring) => simplify(ring, tolerance)).filter((ring) => ring.length > 2);
}

export function packOutline(rings) {
  return rings.map((ring) => { let last = [0, 0]; return ring.map(([x, y]) => { const now = [Math.round(x * 2), Math.round(y * 2)], step = [now[0] - last[0], now[1] - last[1]]; last = now; return step; }).flat().join(","); }).join("|");
}
export function unpackOutline(text) {
  if (!text) return null;
  return text.split("|").map((run) => { const n = run.split(",").map(Number), ring = []; let x = 0, y = 0; for (let i = 0; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; ring.push([x / 2, y / 2]); } return ring; });
}

// District names in a tile, as the map would label them.
export function districtsIn(tile, at) {
  const layer = tile.layers.place, found = [];
  if (!layer) return found;
  const n = 2 ** at.z;
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i), kind = f.properties.class;
    if (!["suburb", "quarter", "neighbourhood"].includes(kind)) continue;
    const [[p]] = f.loadGeometry(), name = f.properties["name:latin"] || f.properties.name_en || f.properties.name;
    if (!name) continue;
    const mercY = Math.PI * (1 - (2 * (at.y + p.y / layer.extent)) / n);
    found.push({ name, kind, lng: ((at.x + p.x / layer.extent) / n) * 360 - 180, lat: (Math.atan(Math.sinh(mercY)) * 180) / Math.PI });
  }
  return found;
}
