import { distanceM, normalizeName } from "../cityBoard.js";
import { SETS } from "./kinds.js";

// A city's list in parts you could do in an afternoon: its places by the
// district the map names, small districts joined to the nearest one. A part
// is named after its biggest districts: "Downtown", "Downtown and Gateway",
// "Shadyside and nearby". Lists without district names go by kind.
//   from: {lat, lng} the parts are ordered by distance to, nearest first; which
//   places are in which part never depends on it
// A part to finish has area: a real name, not the city's own, places enough to
// be an outing and fewer than the whole list, which goes by the city's name.
// Its short name is for the lines that have little room; within is that name as
// a sentence has it, "3 left in the 5th Arrondissement".
const middle = (list) => ({ lat: list.reduce((n, p) => n + p.lat, 0) / list.length, lng: list.reduce((n, p) => n + p.lng, 0) / list.length });
// In Japan the map names city blocks, "Roppongi 6" or "Chuo 1-chome": the
// district is the name without its block number.
const inJapan = (p) => p.lat > 24 && p.lat < 46 && p.lng > 122 && p.lng < 146;
const nameOf = (p) => (inJapan(p) ? p.district.replace(/ \d+(-ch[oō]me)?$/, "") : p.district);
const ROOM = 28;
const cut = (name) => { const at = name.lastIndexOf(" ", ROOM - 1); return `${name.slice(0, at > 8 ? at : ROOM - 1).replace(/[\s,;:.(/&–-]+$/, "")}…`; };
// On a narrow phone a long word and "and nearby" would take a line each.
const shortName = (name, first) => [name, `${first} and nearby`, first].find((n) => n.length <= ROOM && !/\S{12,} and nearby$/.test(n)) || cut(first);
const THE = /^\d+(st|nd|rd|th) |\b(District|Quarter)$/;
// Best first: what the place is known for, then the ones there is a photo of.
const bestFirst = (a, b) => (b.weight || 5) - (a.weight || 5) || !a.mapPhoto - !b.mapPhoto || a.number - b.number;
export function districts(places, from, { least = 4, reach = 3000, city = "" } = {}) {
  const named = places.filter((p) => p.district);
  if (named.length * 2 < places.length || places.length < 12) {
    if (places.length < 12) return [{ name: "", places: [...places].sort(bestFirst) }];
    return SETS.map((set) => ({ name: set.name, places: places.filter((p) => p.set === set.id).sort(bestFirst) })).filter((g) => g.places.length);
  }
  const by = new Map();
  for (const place of named) { const name = nameOf(place); if (!by.has(name)) by.set(name, []); by.get(name).push(place); }
  let groups = [...by].map(([name, list]) => ({ names: new Map([[name, list.length]]), places: list }));
  for (const place of places) if (!place.district) groups.push({ names: new Map(), places: [place] });
  for (;;) {
    let best = null;
    for (const small of groups) {
      if (small.places.length >= least && small.names.size) continue;
      for (const other of groups) {
        if (other === small) continue;
        const away = distanceM(middle(small.places), middle(other.places));
        const cost = away * (small.places.length + other.places.length);
        if (away <= reach && (!best || cost < best.cost)) best = { small, other, cost };
      }
    }
    if (!best) break;
    for (const [name, n] of best.small.names) best.other.names.set(name, (best.other.names.get(name) || 0) + n);
    best.other.places = [...best.other.places, ...best.small.places];
    groups = groups.filter((g) => g !== best.small);
  }
  // Whatever is still alone is a trip of its own.
  const far = groups.filter((g) => !g.names.size || g.places.length < 2), near = groups.filter((g) => !far.includes(g));
  const parts = near.map((g) => {
    const names = [...g.names].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
    const name = names.length < 3 ? names.join(" and ") : `${names[0]} and nearby`, short = shortName(name, names[0]);
    return { name, short, within: `${THE.test(names[0]) ? "the " : ""}${short}`, places: g.places, area: g.places.length >= 3 && g.places.length < places.length && normalizeName(names[0]) !== normalizeName(city), at: middle(g.places) };
  });
  if (far.length) parts.push({ name: parts.length ? "Further out" : "", places: far.flatMap((g) => g.places) });
  return inOrder(parts.map((part) => ({ ...part, places: [...part.places].sort(bestFirst) })), from);
}

// The parts nearest first, "Further out" last; folded, those already finished,
// come after them all. Kinds keep their own order.
export function inOrder(parts, from, folded = new Set()) {
  const away = (part) => (part.at ? distanceM(from, part.at) : 1e9);
  return [...parts].sort((a, b) => folded.has(a.name) - folded.has(b.name) || away(a) - away(b));
}
// Each with how many of its places are done.
export const countParts = (parts, visits) => parts.map((part) => ({ ...part, done: part.places.filter((p) => visits.has(p.id)).length }));
export const partOf = (parts, id) => parts.find((part) => part.area && part.places.some((p) => p.id === id));
// The names of the finished ones, to fold away while there is another part to go to.
export const finishedParts = (parts) => new Set(parts.every((part) => part.done === part.places.length) ? [] : parts.filter((part) => part.area && part.done === part.places.length).map((part) => part.name));
