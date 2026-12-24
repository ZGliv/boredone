// What the Map shows and says about it: the filter (kinds of place, and your
// state with each), how many places that leaves, and place search. Pure: no React, no MapLibre.
import { normalizeKind, venueGroup } from "../venues.js";
import { setOf } from "../album/kinds.js";
import { ELSEWHERE, normalizeName } from "../cityBoard.js";
import { kindLabel } from "../city/placeText.js";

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

// What people type for a kind the app has another word for.
const CAFES = ["cafe", "coffee_shop"], FILMS = ["cinema"], BOOKS = ["books"], SPORTS = ["sports_venue"], MUSIC = ["music_venue"], RINKS = ["ice_rink"];
const WORDS = { pub: ["pub", "bar", "biergarten"], drink: ["bar", "pub"], cocktail: ["bar"], beer: ["pub", "brewery", "biergarten"], taproom: ["brewery"], wine: ["winery"], club: ["nightclub"], "night club": ["nightclub"],
  coffee: CAFES, cafe: CAFES, "coffee shop": CAFES, "coffee house": CAFES, dessert: ["ice_cream", "bakery"], market: ["market"], "farmers market": ["market"],
  theatre: ["theatre"], theater: ["theatre"], movie: FILMS, "movie theater": FILMS, "movie theatre": FILMS, film: FILMS, bookstore: BOOKS, "book store": BOOKS, "book shop": BOOKS, art: ["gallery", "art_gallery", "arts_centre"], "art gallery": ["gallery", "art_gallery"], "arts center": ["arts_centre"],
  concert: MUSIC, "live music": MUSIC, stadium: SPORTS, arena: SPORTS, ballpark: SPORTS, "bike rental": ["bicycle_rental"], bike: ["bicycle_rental"], skating: RINKS, "ice skating": RINKS, "theme park": ["amusement_park"],
  view: ["viewpoint"], overlook: ["viewpoint"], lookout: ["viewpoint"], hike: ["nature_reserve"], hiking: ["nature_reserve"], statue: ["monument"], memorial: ["monument"], graveyard: ["cemetery"],
  church: ["worship"], temple: ["worship"], shrine: ["worship"] };
// The map says only "place of worship": in Asia that is a temple, elsewhere a church.
const ASIA = 60, fits = (word, place) => (word === "church" ? !(place.lng > ASIA) : word === "temple" || word === "shrine" ? place.lng > ASIA : true);
// One of a thing: "bars", "churches", "bakeries".
const single = (word) => (word.length < 4 || /ss$/.test(word) ? word : word.replace(/ies$/, "y").replace(/(ch|sh|x|ss)es$/, "$1").replace(/s$/, ""));
const wordsOf = (text) => normalizeName(text).split(" ").filter(Boolean);
// normalizeName closes an apostrophe up ("d'Orsay" is "dorsay"); people type
// the word after it, so a name is known by both.
const opened = (text) => { const apart = text.replace(/['’`](?=\p{L}{3})/gu, " "); return apart === text ? [text] : [text, apart]; };
// What a place can be found by, worked out once: its names, then the words of
// its name, its kind, its part of town and its line.
const known = new WeakMap();
function textOf(place) {
  if (!known.has(place)) {
    const kind = normalizeKind(place.category), group = kindGroup(place.category);
    known.set(place, { kind, label: single(normalizeName(kindLabel(place.category))), names: [place.name, place.alias].filter(Boolean).flatMap(opened).map(normalizeName), parts: [
      wordsOf(opened(`${place.name} ${place.alias || ""}`).join(" ")), wordsOf(`${kindLabel(place.category)} ${KIND_FILTERS.find((k) => k.id === group)?.label || ""}`),
      wordsOf(`${place.neighborhood === ELSEWHERE ? "" : place.neighborhood || ""} ${place.district || ""}`), wordsOf(opened(place.line || "").join(" "))] });
  }
  return known.get(place);
}
const BY = ["name", "kind", "area", "line"], MIDDLE = 7;

// Places that match a query, best first: [{place, by}], by being what gave it
// away ("name", "kind", "area", "line", or "middle" for the middle of a name).
// The name starts with it, a word in the name does, then its kind or what the
// word means in kinds, its part of town, the line about it. Asked for a kind by
// its own word ("park"), that kind leads, with whatever on the list has the word
// in its name: Frick Park and PNC Park before Park House, a bar. On the list,
// one of that kind called by the word goes first: the zoo before the aviary.
// Last come names with it inside a word: Frauenkirche for "kirche", and
// Sacramento for "ramen", as no rule tells the two apart in every language.
// Accents, case and plurals are ignored.
// Fewer than two letters match nothing, two only names.
//   listed: Set of ids on the list, which go first among equals
export function findPlaces(places, query, { limit = 8, listed = new Set() } = {}) {
  const q = normalizeName(query), words = q.split(" ");
  if (q.length < 2) return [];
  const starts = (word, typed) => word.startsWith(typed) || single(word) === single(typed);
  // In a sentence a short word has to be the whole word: "bar", not "baroque".
  const says = (word, typed) => (typed.length > 3 ? starts(word, typed) : single(word) === single(typed));
  // "movies" is one of "movie", not of "movy".
  const word = single(q), meant = WORDS[[word, q.replace(/s$/, "")].find((w) => Object.hasOwn(WORDS, w))] || [];
  const isKind = places.some((place) => textOf(place).label === word), hits = [];
  for (const place of places) {
    const { kind, label, names, parts } = textOf(place);
    const at = names.map((name) => (name.startsWith(q) ? 0 : name.includes(` ${q}`) ? 1 : name.includes(q) ? MIDDLE : 9));
    let score = Math.min(...at), by = "name";
    if (score > 1 && q.length > 2) {
      // Every word typed has to be found, the last of them furthest down.
      let depth = Math.max(...words.map((word) => { const n = parts.findIndex((part, i) => part.some((w) => (i === 3 ? says : starts)(w, word))); return n < 0 ? 9 : n; }));
      if (depth > 1 && meant.includes(kind) && fits(word, place)) depth = 1;
      if (depth < 4) { score = 2 + depth; by = BY[depth]; }
    }
    const ofKind = isKind && (label === word || meant.includes(kind)), called = ofKind && names.some((name) => ` ${name}`.includes(` ${word}`));
    if (ofKind || (isKind && listed.has(place.id) && parts[0].some((w) => single(w) === word))) score = -1;
    const named = score === 0 || score === 1;
    if (score < 9) hits.push({ place, by, score, order: [listed.has(place.id) ? 0 : 1, listed.has(place.id) && !called ? 1 : 0, !named && !place.mapPhoto ? 1 : 0, !named && !place.website ? 1 : 0, names[0].length] });
  }
  const order = (a, b) => a.score - b.score || a.order.reduce((d, n, i) => d || n - b.order[i], 0) || a.place.name.localeCompare(b.place.name);
  hits.sort(order);
  return hits.slice(0, limit).map(({ place, by, score }) => ({ place, by: score === MIDDLE ? "middle" : by }));
}
export const searchPlaces = (places, query, limit = 8, listed) => findPlaces(places, query, { limit, listed }).map((hit) => hit.place);
