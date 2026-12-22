import { distanceM } from "../cityBoard.js";
import { SETS } from "./kinds.js";

// A city's list in parts you could do in an afternoon: its places by the
// district the map names, small districts joined to the nearest one. A part
// is named after its biggest districts: "Downtown", "Downtown and Gateway",
// "Shadyside and nearby" (then `lead` is "Shadyside", for setting the rest
// small). Lists without district names go by kind.
//   from: {lat, lng} the parts are ordered by distance to, nearest first
const middle = (list) => ({ lat: list.reduce((n, p) => n + p.lat, 0) / list.length, lng: list.reduce((n, p) => n + p.lng, 0) / list.length });
// In Japan the map names city blocks, "Roppongi 6" or "Chuo 1-chome": the
// district is the name without its block number.
const inJapan = (p) => p.lat > 24 && p.lat < 46 && p.lng > 122 && p.lng < 146;
const nameOf = (p) => (inJapan(p) ? p.district.replace(/ \d+(-ch[oō]me)?$/, "") : p.district);
export function districts(places, from, { least = 4, reach = 3000 } = {}) {
  const named = places.filter((p) => p.district);
  if (named.length * 2 < places.length || places.length < 12) {
    if (places.length < 12) return [{ name: "", places }];
    return SETS.map((set) => ({ name: set.name, places: places.filter((p) => p.set === set.id) })).filter((g) => g.places.length);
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
    return { name: names.length < 3 ? names.join(" and ") : `${names[0]} and nearby`, ...(names.length > 2 && { lead: names[0] }), places: g.places };
  }).sort((a, b) => distanceM(from, middle(a.places)) - distanceM(from, middle(b.places)));
  if (far.length) parts.push({ name: parts.length ? "Further out" : "", places: far.flatMap((g) => g.places) });
  return parts.map((part) => ({ ...part, places: [...part.places].sort((a, b) => a.number - b.number) }));
}
