// Short factual text about places and saves. Pure.
import { normalizeKind } from "../venues.js";
import { ELSEWHERE, normalizeName } from "../cityBoard.js";

const KIND_WORDS = { books: "Bookshop", ice_cream: "Ice cream", biergarten: "Beer garden", amusement_arcade: "Arcade", escape_game: "Escape room", theatre: "Theater", worship: "Place of worship" };
// "Coffee shop", "Music venue"; "" when the category is empty.
export function kindLabel(category = "") {
  const kind = normalizeKind(category);
  if (!kind) return "";
  if (KIND_WORDS[kind]) return KIND_WORDS[kind];
  const words = kind.replace(/_/g, " ");
  return words[0].toUpperCase() + words.slice(1);
}
// "Bar in Polish Hill"; "Bar near Baixa" when all that is known is the nearest
// district name on the map; or just "Bar", also when that district is the place
// itself.
export function placeLine(place) {
  const kind = kindLabel(place?.category);
  const hood = (place?.neighborhood !== ELSEWHERE && place?.neighborhood) || "", area = hood || place?.district || "", near = area && normalizeName(area) === normalizeName(place?.name || "") ? "" : area;
  return kind && near ? `${kind} ${hood ? "in" : "near"} ${near}` : kind || near;
}
// The street in an address, to stand under "Directions": "800 Vinial Street",
// "Via Bolzano, 7". Some addresses are directions in words ("between 5th
// Avenue, ...", "to the east of Squirrel Hill"); cut short those say nothing.
const IN_WORDS = /^(about|above|across|after|along|around|at|before|behind|below|beside|between|beyond|by|close|corner|down|entrance|from|in|inside|just|near|next|off|on|opposite|outside|over|past|the corner|to|under|up|within)\b|\b(side|corner|end|north|south|east|west|minutes?|walk) (of|from)\b/i;
// "161, Sajik-ro" puts the number first, so the two stay together; a floor or a
// Budapest district ("XIV, Állatkerti körút 9-11") is passed over.
const NUMBER = /^(no\.?\s?|#)?\d+([-/]\d+)*\s?([a-z]|號|-ch[oō]me)?$/i, FLOOR = /^(b?\d+(st|nd|rd|th)?\s?\/?(f|fl|floor)\.?|b\d|[ivxlc]+\.?)$/i;
export function streetOf(address = "") {
  const parts = String(address).split(",").map((part) => part.trim());
  while (FLOOR.test(parts[0])) parts.shift();
  const [first = "", second = ""] = parts;
  if (NUMBER.test(first)) return !second || NUMBER.test(second) || FLOOR.test(second) || IN_WORDS.test(second) || first.length + second.length > 42 ? "" : `${first}, ${second}`;
  if (!first || first.length > 44 || IN_WORDS.test(first)) return "";
  return /^\d+\s?[a-z]?$/i.test(second) && !/\d/.test(first) ? `${first}, ${second}` : first;
}
export const count = (n) => Number(n || 0).toLocaleString("en-US");
