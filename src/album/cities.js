// Which cities your visits were in, and what to draw for each. Pure.
import { distanceM } from "../cityBoard.js";
import { albumPlaces, albumRowNear, stampVisits } from "./album.js";

// The visits to places on the open city's list, repeat visits included.
export const openVisits = (album, done) => new Set(done.filter((o) => stampVisits(album.stamps, [o]).size).map((o) => o.id));

// The city a visit was in: the one whose list the place is on, else the
// closest one with a written list, else the closest one you have opened.
// {id, name, center, row?}
export function cityOfVisit(outing, index, cities, within = 30000) {
  const [kind, listId] = (outing.place?.id || "").split(":");
  const row = (kind === "al" && index?.find((r) => r[0] === listId)) || albumRowNear(outing.place, index);
  if (row) return { id: row[0], name: row[1], region: row[2], country: row[3], center: { lat: row[4], lng: row[5] }, geonames: row[7], row };
  const near = (cities || []).filter((c) => c.center && Number.isFinite(outing.place?.lat)).map((c) => ({ c, away: distanceM(outing.place, c.center) })).sort((a, b) => a.away - b.away)[0];
  return near && near.away <= within ? { id: `near:${near.c.id}`, name: near.c.name, center: near.c.center, cityId: near.c.id } : null;
}

const places = (n) => `${n} ${n === 1 ? "place" : "places"}`;
const newest = (visits) => (a, b) => (visits.get(b.id)?.visitDate || "").localeCompare(visits.get(a.id)?.visitDate || "");
// The open city, then every other city you have been to:
// {id, name, center, open, count: "9 of 50", places to draw, visitIds}.
// A city whose list did not load, or where you only went to places that are
// not on it, shows those places and counts them plainly.
export function visitedCities({ album, city, done, where, lists, outings }) {
  const towns = [], mine = done.filter((o) => { const c = where.get(o.id); return !c || c.id === album.id; });
  const openIds = done.filter((o) => where.get(o.id) === null && stampVisits(album.stamps, [o]).size).map((o) => o.id);
  const offList = (list) => [...new Map(list.map((o) => [o.place.id, o.place])).values()];
  const center = album.center || city?.center;
  if (center) {
    const been = album.stamps.filter((p) => album.visits.has(p.id)).sort(newest(album.visits)), others = mine.filter((o) => where.get(o.id)?.id === album.id);
    towns.push({ id: album.id, name: album.name, center, open: true, count: been.length || !others.length ? (album.stamps.length ? `${been.length} of ${album.stamps.length}` : "") : places(offList(others).length),
      places: been.length ? been : offList(others), visitIds: [...openIds, ...others.map((o) => o.id)] });
  }
  const rest = new Map();
  for (const o of done) { const c = where.get(o.id); if (c && c.id !== album.id) { if (!rest.has(c.id)) rest.set(c.id, { c, visits: [] }); rest.get(c.id).visits.push(o); } }
  for (const { c, visits } of rest.values()) {
    const file = lists.get(c.id), list = file ? albumPlaces(file, album.swaps[c.id]) : [], filled = stampVisits(list, outings);
    const been = list.filter((p) => filled.has(p.id)).sort(newest(filled)), drawn = been.length ? been : offList(visits);
    towns.push({ id: c.cityId || c.id, name: c.name, region: c.region, country: c.country, geonames: c.geonames, center: c.center, open: false, count: been.length ? `${been.length} of ${list.length}` : places(drawn.length), places: drawn, visitIds: visits.map((o) => o.id) });
  }
  return towns;
}
