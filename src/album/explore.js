// Everything a city has, in the order worth looking at. Pure.
import { distanceM, venueKey } from "../cityBoard.js";
import { KIND_FILTERS, kindGroup } from "../map/mapFilter.js";

// A name on several doors in one city is a chain: still there to find, after
// the places that are only here. Worked out once per set of places.
const CHAIN = 3, known = new WeakMap();
function chainsOf(places) {
  if (!known.has(places)) {
    const doors = new Map();
    for (const place of places) { const key = venueKey(place.name); if (key) doors.set(key, (doors.get(key) || 0) + 1); }
    known.set(places, new Set(places.filter((place) => doors.get(venueKey(place.name)) >= CHAIN).map((place) => place.id)));
  }
  return known.get(places);
}

// [{id, label, places}], one for each kind the city has: the list's own first,
// then those with a photo, then those with a website, then the rest and the
// chains; nearest first within each.
//   listed: Set of ids on the list; from: {lat, lng} or null
export function byKind(places, listed, from) {
  const chains = chainsOf(places), rank = new Map(), groups = new Map(KIND_FILTERS.map((kind) => [kind.id, []]));
  for (const place of places) {
    rank.set(place.id, [listed.has(place.id) ? (place.mapPhoto ? 0 : 1) : (chains.has(place.id) ? 4 : 0) + (place.mapPhoto ? 2 : place.website ? 3 : 4), from ? distanceM(from, place) : 0]);
    groups.get(kindGroup(place.category))?.push(place);
  }
  const order = (a, b) => { const [x, m] = rank.get(a.id), [y, n] = rank.get(b.id); return x - y || m - n || a.id.localeCompare(b.id); };
  return KIND_FILTERS.map(({ id, label }) => ({ id, label, places: groups.get(id).sort(order) })).filter((group) => group.places.length);
}

// Where to go on to from a place: close by, and a photo is worth a longer walk.
// [{place, away}], away in metres. listed: Set of ids on the list, which may be
// one door of a chain.
export function nearbyPlaces(place, places, { within = 1500, limit = 10, listed } = {}) {
  if (!Number.isFinite(place?.lat)) return [];
  const chains = chainsOf(places), far = (row) => row.away + (row.place.mapPhoto ? 0 : within);
  return places.filter((p) => p.id !== place.id && Math.abs(p.lat - place.lat) < within / 111000 && (listed?.has(p.id) || !chains.has(p.id)))
    .map((p) => ({ place: p, away: distanceM(place, p) })).filter((row) => row.away <= within)
    .sort((a, b) => far(a) - far(b) || a.place.id.localeCompare(b.place.id)).slice(0, limit);
}
