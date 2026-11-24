// What the Map shows and says about it: the filter (kinds of place, and your
// state with each), the one count line under the map, the places in view for
// the list, and place search by name. Pure: no React, no MapLibre.
import { VENUE_GROUPS, venueGroup } from "../venues.js";
import { normalizeName } from "../cityBoard.js";

// Kind chips, in the order the filter sheet shows them. Each is a venue group.
// noun: [one, many] for the count line ("1 bar", "231 bars").
export const KIND_FILTERS = [
  { id: "food", label: "Food", icon: "food", noun: ["place to eat", "places to eat"] },
  { id: "drinks", label: "Bars", icon: "cocktail", noun: ["bar", "bars"] },
  { id: "coffee", label: "Coffee", icon: "coffee", noun: ["coffee spot", "coffee spots"] },
  { id: "culture", label: "Culture", icon: "columns", noun: ["culture spot", "culture spots"] },
  { id: "outdoors", label: "Outdoors", icon: "tree", noun: ["park or view", "parks and views"] },
  { id: "play", label: "Play", icon: "play", noun: ["place to play", "places to play"] },
].filter((kind) => VENUE_GROUPS[kind.id]);

// Your state with a place: done (gold), on your pile (saved or planned, blue)
// or not yet.
export const STATE_FILTERS = [
  { id: "all", label: "All" },
  { id: "done", label: "Done" },
  { id: "pile", label: "On pile" },
  { id: "todo", label: "Not yet" },
];
export const NO_FILTER = Object.freeze({ kinds: Object.freeze([]), state: "all" });

export function stateOf(state) {
  if (state === "done") return "done";
  if (state === "saved" || state === "planned") return "pile";
  return "todo";
}
export const isFiltered = (filter) => !!filter && (filter.kinds.length > 0 || filter.state !== "all");

// Places that pass the filter, in their original order. Returns the same
// array when nothing is filtered, so the map is not re-painted for nothing.
export function filterPlaces(places, states = new Map(), filter = NO_FILTER) {
  if (!isFiltered(filter)) return places;
  const kinds = new Set(filter.kinds);
  return places.filter((place) => (!kinds.size || kinds.has(venueGroup(place.category)))
    && (filter.state === "all" || stateOf(states.get(place.id)) === filter.state));
}

// How many places each chip would show, given the other half of the filter:
// kind counts under the chosen state, state counts under the chosen kinds.
export function filterCounts(places, states = new Map(), filter = NO_FILTER) {
  const kinds = Object.fromEntries(KIND_FILTERS.map((kind) => [kind.id, 0]));
  const byState = { all: 0, done: 0, pile: 0, todo: 0 };
  const chosen = new Set(filter.kinds);
  for (const place of places) {
    const group = venueGroup(place.category), state = stateOf(states.get(place.id));
    if ((filter.state === "all" || state === filter.state) && group in kinds) kinds[group]++;
    if (!chosen.size || chosen.has(group)) { byState.all++; byState[state]++; }
  }
  return { kinds, states: byState };
}

const STATE_WORDS = { done: "done", pile: "on your pile", todo: "to go" };
// The one line under the map. With no filter it is the Board's own count
// (progress.done of progress.total); with one, how many places it leaves.
//   "1,601 places", "2 of 1,601 done", "231 bars", "3 bars on your pile",
//   "12 done", "1,599 to go"
export function countLine({ shown, total, done = 0, filter = NO_FILTER }) {
  const n = (value) => Number(value || 0).toLocaleString("en-US");
  if (!isFiltered(filter)) return done > 0 ? `${n(done)} of ${n(total)} done` : `${n(total)} ${total === 1 ? "place" : "places"}`;
  const kind = filter.kinds.length === 1 ? KIND_FILTERS.find((k) => k.id === filter.kinds[0]) : null;
  const noun = kind ? kind.noun[shown === 1 ? 0 : 1] : filter.kinds.length ? (shown === 1 ? "place" : "places") : "";
  const words = [n(shown), noun, filter.state === "all" ? "" : STATE_WORDS[filter.state]].filter(Boolean);
  if (words.length === 1) words.push(shown === 1 ? "place" : "places");
  return words.join(" ");
}

// The places inside the map's view, nearest its centre first, capped so the
// list stays quick. bounds: {west, south, east, north}; center: {lat, lng}.
// Returns {total, rows}: how many are in view, and the first `limit` of them.
export function placesInView(places, bounds, center, limit = 80) {
  if (!bounds) return { total: 0, rows: [] };
  const { west, south, east, north } = bounds;
  const wraps = west > east;
  const inside = places.filter((place) => place.lat >= south && place.lat <= north
    && (wraps ? place.lng >= west || place.lng <= east : place.lng >= west && place.lng <= east));
  const c = center || { lat: (south + north) / 2, lng: (west + east) / 2 };
  const scale = Math.cos((c.lat * Math.PI) / 180);
  const away = (place) => ((place.lng - c.lng) * scale) ** 2 + (place.lat - c.lat) ** 2;
  const rows = inside.map((place) => [away(place), place]).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name))
    .slice(0, limit).map(([, place]) => place);
  return { total: inside.length, rows };
}

// Places whose name matches a query, best first: the name starts with it,
// then a word in it does, then it appears anywhere. Accents and case are
// ignored. Fewer than two letters match nothing.
export function searchPlaces(places, query, limit = 8) {
  const q = normalizeName(query);
  if (q.length < 2) return [];
  const hits = [];
  for (const place of places) {
    const name = normalizeName(place.name);
    const at = name.indexOf(q);
    if (at < 0) continue;
    const score = at === 0 ? 0 : name[at - 1] === " " ? 1 : 2;
    hits.push([score, name.length, place]);
  }
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].name.localeCompare(b[2].name)).slice(0, limit).map((hit) => hit[2]);
}
