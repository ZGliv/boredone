// Geometry for drawing an outline (rings of metres). Pure.
import { area, inRing } from "./outline.js";

export function bounds(rings) {
  const xs = rings.flatMap((r) => r.map((p) => p[0])), ys = rings.flatMap((r) => r.map((p) => p[1]));
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
// The SVG path of rings, scaled, with the place's own point at (ox, oy).
// Fill it "nonzero": pieces of one building may overlap.
export const pathOf = (rings, scale, ox, oy) => rings.map((ring) => `M${ring.map(([x, y]) => `${(ox + x * scale).toFixed(1)} ${(oy + y * scale).toFixed(1)}`).join("L")}Z`).join("");

// In a line of type a cathedral stands bigger than a cafe, but both fit.
export function markScale(rings, size) {
  const b = bounds(rings), m = Math.max(b.w, b.h);
  const px = size * Math.max(0.66, Math.min(1, 0.66 + (0.34 * Math.log(m / 18)) / Math.log(20)));
  const scale = px / m;
  return { scale, ox: size / 2 - (b.x + b.w / 2) * scale, oy: size / 2 - (b.y + b.h / 2) * scale };
}

// Where a word of this width-to-height ratio goes inside an outline: {x, y, w}
// in metres, or null when nothing fits. Of the spots nearly as wide as the
// widest, the one nearest the middle, so it does not sit off in a wing.
export function widestSpot(rings, ratio) {
  const b = bounds(rings);
  const inside = (p) => { let winding = 0; for (const ring of rings) if (inRing(p, ring)) winding += area(ring) > 0 ? 1 : -1; return winding > 0; };
  const fits = (x, y, w) => { for (let a = -6; a <= 6; a++) for (const e of [-1, 0, 1]) if (!inside([x + (a / 12) * w, y + (e * w) / ratio / 2])) return false; return true; };
  const spots = [];
  for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) spots.push([b.x + (b.w * i) / 24, b.y + (b.h * j) / 24]);
  let widest = 0, best = null;
  for (const at of spots) while (fits(...at, widest + b.w / 40)) { widest += b.w / 40; best = at; }
  if (!best) return null;
  const off = ([x, y]) => Math.hypot(x - b.x - b.w / 2, y - b.y - b.h / 2);
  const [x, y] = spots.filter((at) => fits(...at, widest * 0.9)).sort((p, q) => off(p) - off(q))[0] || best;
  return { x, y, w: widest * 0.9 };
}

export const pxPerMetre = (zoom, lat) => (512 * 2 ** zoom) / (40075016.686 * Math.cos((lat * Math.PI) / 180));
