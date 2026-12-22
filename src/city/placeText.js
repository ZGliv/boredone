// Short factual text about places and saves. Pure.
import { normalizeKind } from "../venues.js";
import { ELSEWHERE } from "../cityBoard.js";

const KIND_WORDS = { books: "Bookshop", ice_cream: "Ice cream", biergarten: "Beer garden", amusement_arcade: "Arcade", escape_game: "Escape room", theatre: "Theater", worship: "Place of worship" };
// "Coffee shop", "Music venue"; "" when the category is empty.
export function kindLabel(category = "") {
  const kind = normalizeKind(category);
  if (!kind) return "";
  if (KIND_WORDS[kind]) return KIND_WORDS[kind];
  const words = kind.replace(/_/g, " ");
  return words[0].toUpperCase() + words.slice(1);
}
// "Bar in Polish Hill", or just "Bar" when the neighbourhood is unknown.
export function placeLine(place) {
  const kind = kindLabel(place?.category);
  const hood = (place?.neighborhood !== ELSEWHERE && place?.neighborhood) || place?.district || "";
  return kind && hood ? `${kind} in ${hood}` : kind || hood;
}
// The street in an address, to stand under "Directions": "800 Vinial Street",
// "Via Bolzano, 7". Some addresses are directions in words ("between 5th
// Avenue, ...", "to the east of Squirrel Hill"); cut short those say nothing.
const IN_WORDS = /^(about|above|across|after|along|around|at|before|behind|below|beside|between|beyond|by|close|corner|down|entrance|from|in|inside|just|near|next|off|on|opposite|outside|over|past|the corner|to|under|up|within)\b|\b(side|corner|end|north|south|east|west|minutes?|walk) (of|from)\b/i;
export function streetOf(address = "") {
  const [first, second = ""] = String(address).split(",").map((part) => part.trim());
  if (!first || first.length > 44 || IN_WORDS.test(first)) return "";
  return /^\d+\s?[a-z]?$/i.test(second) && !/\d/.test(first) ? `${first}, ${second}` : first;
}
export const count = (n) => Number(n || 0).toLocaleString("en-US");
