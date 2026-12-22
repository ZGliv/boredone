// Where a still map has to point so what is drawn on it can be read. Pure.
const TILE = 512;
const mercator = ({ lat, lng }) => { const r = (lat * Math.PI) / 180; return { x: (lng + 180) / 360, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 }; };
const fromMercator = ({ x, y }) => ({ lng: x * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI });

// Between places and pixels of a box ({w, h}) showing a view ({center, zoom}).
export function projector({ center, zoom }, box) {
  const c = mercator(center), size = TILE * 2 ** zoom;
  return {
    toPixel: (place) => { const m = mercator(place); return { x: box.w / 2 + (m.x - c.x) * size, y: box.h / 2 + (m.y - c.y) * size }; },
    toPlace: ({ x, y }) => fromMercator({ x: c.x + (x - box.w / 2) / size, y: c.y + (y - box.h / 2) / size }),
  };
}

// The view that holds most of a list, below what lies on the top of the box.
//   share: how much of it, counted from its middle, so one far beach does not
//   shrink the city to a dot; keep: places that must be on it unless they are
//   that far beach
export function fitList(places, box, { top = 0, pad = 18, share = 0.75, near = 14, far = 9.5, keep = [] } = {}) {
  const points = places.map(mercator), middle = (key) => points.map((p) => p[key]).sort((a, b) => a - b)[points.length >> 1];
  const mid = { x: middle("x"), y: middle("y") }, away = (p) => Math.hypot(p.x - mid.x, p.y - mid.y);
  const byMiddle = [...points].sort((a, b) => away(a) - away(b)), at = (part) => byMiddle[Math.max(1, Math.ceil(points.length * part)) - 1], kept = byMiddle.slice(0, byMiddle.indexOf(at(share)) + 1);
  // Three times as far out as most of the list still counts as in the city.
  kept.push(...keep.map(mercator).filter((p) => away(p) <= 3 * away(at(0.75))));
  const xs = kept.map((p) => p.x), ys = kept.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const room = { w: Math.max(40, box.w - 2 * pad), h: Math.max(40, box.h - top - 2 * pad) };
  const zoom = Math.max(far, Math.min(near, Math.log2(Math.min(room.w / Math.max(1e-9, x1 - x0), room.h / Math.max(1e-9, y1 - y0)) / TILE)));
  return { center: fromMercator({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 - top / 2 / (TILE * 2 ** zoom) }), zoom };
}

const REGION = 7.4; // as close as a map of whole cities goes unless they crowd
const COUNTRY = 4.6; // farther out, the map says nothing about where you were
const overlap = (a, b, gap = 3) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
// One map for these cities, each with its marks around its own spot: {w, up,
// down} are the pixels it takes beside, above and below it. null when it
// cannot be read: marks on top of each other, or too far out.
//   keep: {w, h} of the top right corner to leave free
export function cityView(cities, box, keep = null) {
  const points = cities.map((c) => mercator(c.center)), pad = 8;
  const rectsAt = (size) => cities.map((c, i) => ({ x: points[i].x * size - c.w / 2, y: points[i].y * size - c.up, w: c.w, h: c.up + c.down }));
  for (const top of keep ? [0, keep.h] : [0]) {
    const tryAt = (zoom) => {
      const size = TILE * 2 ** zoom, rects = rectsAt(size);
      const x0 = Math.min(...rects.map((r) => r.x)), x1 = Math.max(...rects.map((r) => r.x + r.w)), y0 = Math.min(...rects.map((r) => r.y)), y1 = Math.max(...rects.map((r) => r.y + r.h));
      const fits = cities.length === 1 || (x1 - x0 <= box.w - 2 * pad && y1 - y0 <= box.h - top - 2 * pad);
      const left = (x0 + x1 - box.w) / 2, up = (y0 + y1 - box.h - top) / 2;
      const corner = keep && !top && { x: left + box.w - keep.w, y: up, w: keep.w, h: keep.h };
      const clear = rects.every((a, i) => rects.every((b, j) => j <= i || !overlap(a, b)) && !(corner && overlap(a, corner)));
      return { fits, clear, view: { zoom, center: fromMercator({ x: (left + box.w / 2) / size, y: (up + box.h / 2) / size }) } };
    };
    let closest = 12;
    while (closest > COUNTRY && !tryAt(closest).fits) closest -= 0.1;
    if (closest <= COUNTRY) continue;
    for (let zoom = Math.min(REGION, closest); zoom <= closest + 0.001; zoom += 0.2) { const got = tryAt(zoom); if (got.clear) return got.view; }
  }
  return cities.length === 1 ? cityView(cities, box) : null;
}

// Cities in as few maps as can be read, split between the two farthest apart.
export function cityMaps(cities, boxFor, keep = null) {
  const split = (group) => {
    if (group.length < 2 || cityView(group, boxFor(group.length === cities.length ? 1 : 2), keep)) return [group];
    let far = [group[0], group[1]], most = -1;
    const away = (a, b) => { const p = mercator(a.center), q = mercator(b.center); return Math.hypot(p.x - q.x, p.y - q.y); };
    for (const a of group) for (const b of group) if (away(a, b) > most) { most = away(a, b); far = [a, b]; }
    const one = group.filter((c) => away(c, far[0]) <= away(c, far[1]));
    return one.length === group.length ? group.map((c) => [c]) : [...split(one), ...split(group.filter((c) => !one.includes(c)))];
  };
  return cities.length ? split(cities) : [];
}
