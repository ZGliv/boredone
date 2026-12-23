// Reads the map's own tiles for the city files: district names, and the rivers
// between them. Pure: no network.
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

const TILE_ZOOM = 14;
export function tileOf(place, z = TILE_ZOOM) {
  const n = 2 ** z, lat = (place.lat * Math.PI) / 180;
  return { z, x: Math.floor(((place.lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n) };
}
export const readTile = (buffer) => new VectorTile(new PbfReader(buffer));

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
