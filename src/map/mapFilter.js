// What the Map shows and says about it: the filter (kinds of place, and your
// state with each), how many places that leaves, and place search by name. Pure: no React, no MapLibre.
import { venueGroup } from "../venues.js";
import { setOf } from "../album/kinds.js";
import { normalizeName } from "../cityBoard.js";

// The group a place is filed under. The nearby guide's kinds have their own
// (venues.js); a cathedral or a beach goes by its set, and so does whatever a
// list files under its sights.
const SET_GROUPS = { sights: "sights", culture: "culture", outdoors: "outdoors", do: "play", eat: "food", drink: "drinks" };
export const kindGroup = (category) => { const set = setOf(category); return set === "sights" ? set : venueGroup(category) || SET_GROUPS[set]; };

// Kinds, in the order the city panel shows them.
// noun: [one, many] for the count line ("1 bar", "231 bars").
export const KIND_FILTERS = [
  { id: "sights", label: "Sights", noun: ["sight", "sights"] },
  { id: "food", label: "Food", noun: ["place to eat", "places to eat"] },
  { id: "drinks", label: "Bars", noun: ["bar", "bars"] },
  { id: "coffee", label: "Coffee", noun: ["coffee spot", "coffee spots"] },
  { id: "culture", label: "Culture", noun: ["culture spot", "culture spots"] },
  { id: "outdoors", label: "Outdoors", noun: ["park or view", "parks and views"] },
  { id: "play", label: "Things to do", noun: ["thing to do", "things to do"] },
];

// Your state with a place: been (green), saved or planned (rust), or not yet.
export const STATE_FILTERS = [
  { id: "all", label: "All" },
  { id: "done", label: "Been" },
  { id: "pile", label: "Saved" },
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
  return places.filter((place) => (!kinds.size || kinds.has(kindGroup(place.category)))
    && (filter.state === "all" || stateOf(states.get(place.id)) === filter.state));
}

// How many places each word would show, given the other half of the filter:
// kind counts under the chosen state, state counts under the chosen kinds.
export function filterCounts(places, states = new Map(), filter = NO_FILTER) {
  const kinds = Object.fromEntries(KIND_FILTERS.map((kind) => [kind.id, 0]));
  const byState = { all: 0, done: 0, pile: 0, todo: 0 };
  const chosen = new Set(filter.kinds);
  for (const place of places) {
    const group = kindGroup(place.category), state = stateOf(states.get(place.id));
    if ((filter.state === "all" || state === filter.state) && group in kinds) kinds[group]++;
    if (!chosen.size || chosen.has(group)) { byState.all++; byState[state]++; }
  }
  return { kinds, states: byState };
}

// What the map is showing, under the city's name: "1,601 places", "231 bars",
// "3 bars, saved".
export function showing(shown, filter = NO_FILTER) {
  const kind = filter.kinds.length === 1 ? KIND_FILTERS.find((k) => k.id === filter.kinds[0]) : null;
  const what = `${Number(shown || 0).toLocaleString("en-US")} ${(kind?.noun || ["place", "places"])[shown === 1 ? 0 : 1]}`;
  return filter.state === "all" ? what : `${what}, ${STATE_FILTERS.find((s) => s.id === filter.state).label.toLowerCase()}`;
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
