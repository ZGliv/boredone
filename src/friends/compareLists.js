// A friend's list beside your own visits. Pure.
import { atStamps } from "../album/album.js";
import { RANK_GROUPS, rankGroup, tierOf } from "../album/ranks.js";
import { placeForOuting } from "../city/cityPlaces.js";

// The places of a link's rows: a listed one by its key, any other matched to
// the list, then to the open city's places, by its name and where it is; else
// as it was sent. listed: the list with its spares.
// -> {rows: [{place, tier}], gone: how many keys the list no longer has}
export function placesOf(rows, { list, listed, places, placeById }) {
  const byId = new Map(listed.map((place) => [place.id, place])), seen = new Set(), found = [];
  let gone = 0;
  for (const { tier, key, name, kind, lat, lng } of rows) {
    const bare = key ? null : { id: ["friend", name.slice(0, 120), lat, lng].filter((part) => part != null).join("-"), name, category: kind, address: "", website: "",
      // Without a position it was typed by hand, there as here.
      ...(lat == null ? { source: "You" } : { source: "", lat, lng }) };
    const hit = key ? byId.get(`al:${list}:${key}`) : placeForOuting({ place: bare }, listed, byId) || placeForOuting({ place: bare }, places, placeById) || bare;
    if (!hit) { gone++; continue; }
    if (seen.has(hit.id)) continue;
    seen.add(hit.id);
    found.push({ place: placeById.get(hit.id) || hit, tier });
  }
  return { rows: found, gone };
}

// What you said last of the places you have been: place id -> 5, 3, 1, or 0
// for one you said nothing of.
export function yourWords(places, outings) {
  const words = new Map(), byId = new Map(places.map((place) => [place.id, place]));
  const visits = atStamps(places, outings).filter((o) => o.status === "visited" && o.place).sort((a, b) => (b.visitDate || "").localeCompare(a.visitDate || "") || (b.createdAt || "").localeCompare(a.createdAt || ""));
  for (const visit of visits) {
    const place = placeForOuting(visit, places, byId);
    if (place && !words.get(place.id)) words.set(place.id, tierOf(visit.rating));
  }
  return words;
}

// rows: [{place, tier, mine}], mine undefined where you have not been.
// -> {both: how many you have both been to, loved: [names], differ: [rows, the
// furthest apart first]}. With one or two in common there is nothing to say.
export function compareLists(rows, least = 3) {
  const both = rows.filter((row) => row.mine != null);
  if (both.length < least) return null;
  const apart = (row) => (row.mine ? Math.abs(row.tier - row.mine) : 0);
  return { both: both.length, loved: both.filter((row) => row.tier === 5 && row.mine === 5).map((row) => row.place.name),
    differ: both.filter(apart).sort((a, b) => apart(b) - apart(a)).slice(0, 3) };
}

// In their two groups again, numbered as they were.
export const grouped = (rows) => RANK_GROUPS.map(({ id, name }) => ({ id, name, rows: rows.filter(({ place }) => rankGroup(place) === id) })).filter((group) => group.rows.length);

// "Zack loved it, you would not go again".
const SAID = { 5: "loved it", 3: "found it fine", 1: "would not go again" };
export const saysOf = (by, { tier, mine }) => `${by || "Your friend"} ${SAID[tier]}, you ${SAID[mine]}`;
// "Aiello's, PPG Place and 4 more".
export function nameSome(names, most = 5) {
  const shown = names.slice(0, names.length > most + 1 ? most : most + 1), left = names.length - shown.length, last = left ? `${left} more` : shown.pop();
  return shown.length ? `${shown.join(", ")} and ${last}` : last;
}
