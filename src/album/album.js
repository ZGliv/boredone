// A city's album: the finite list of places to stamp. Pure: no React, no
// storage, no network. An album place is an ordinary place record (same id
// rules, same matching), so saves, visits and the map treat it like any other.
import { distanceM, matchVisits, normalizeName, sameVenue, venueKey } from "../cityBoard.js";
import { normalizeKind, venueGroup } from "../venues.js";
import { SETS, setOf } from "./kinds.js";

const km = (a, b) => distanceM(a, b) / 1000;

// index rows: [id, name, region, country, lat, lng, count, GeoNames id]
const rowPoint = (row) => ({ lat: row[4], lng: row[5] });
// The album for a picked city: its own by name (some guides centre a city far
// from where the map does), else the nearest one that still covers it, so
// Mt. Lebanon opens Pittsburgh's.
export function albumRowFor(city, index) {
  const point = city?.center;
  if (!point || !index?.length) return null;
  const name = normalizeName(city.name || "");
  let named = null, nearest = null;
  for (const row of index) {
    if (Math.abs(row[4] - point.lat) > 0.5) continue;
    const away = km(point, rowPoint(row));
    if (away <= 40 && normalizeName(row[1]) === name && (!named || away < named.away)) named = { row, away };
    if (away <= 12 && (!nearest || away < nearest.away)) nearest = { row, away };
  }
  return (named || nearest)?.row || null;
}
// The album a visit belongs to when no city is open: the closest centre.
export function albumRowNear(point, index, within = 30) {
  let best = null;
  if (!Number.isFinite(point?.lat) || !Number.isFinite(point?.lng)) return null;
  for (const row of index || []) {
    if (Math.abs(row[4] - point.lat) > 0.4) continue;
    const away = km(point, rowPoint(row));
    if (away <= within && (!best || away < best.away)) best = { row, away };
  }
  return best?.row || null;
}

const wikiUrl = (site, title) => `https://en.${site}.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
const stampPlace = (album, stamp) => ({
  id: `al:${album.id}:${stamp.i}`, name: stamp.n, category: stamp.k, kind: stamp.k, set: setOf(stamp.k),
  lat: stamp.lat, lng: stamp.lng, address: stamp.a || "", website: stamp.u || "", line: stamp.t || "", weight: stamp.s || 5,
  // A Wikipedia list credits each place's own article; a guide list its guide.
  ...(album.source === "wikipedia" ? { source: "Wikipedia", sourceUrl: wikiUrl("wikipedia", stamp.w || stamp.n) } : { source: "Wikivoyage", sourceUrl: wikiUrl("wikivoyage", album.guide) }),
});
export const stampKey = (place) => place.id.split(":").slice(2).join(":");

// The list as this person has it. swaps: {key taken out: key put in}; a swap
// keeps the slot, so the numbers on the other stamps never move.
export function albumPlaces(album, swaps = {}) {
  if (!album) return [];
  const all = new Map([...album.places, ...album.spares].map((stamp) => [stamp.i, stamp]));
  return album.places.map((stamp, slot) => {
    let key = stamp.i;
    for (let hops = 0; swaps[key] && all.has(swaps[key]) && hops < 50; hops++) key = swaps[key];
    return { ...stampPlace(album, all.get(key)), number: slot + 1 };
  });
}
// The spare that takes a place's slot: the same set when there is one, so
// swapping out a bar offers a bar.
export function spareFor(album, swaps, place) {
  const used = new Set([...Object.keys(swaps), ...Object.values(swaps)]);
  const left = album.spares.filter((stamp) => !used.has(stamp.i));
  return left.find((stamp) => setOf(stamp.k) === place.set) || left[0] || null;
}

// Records seen from the album: a visit or save at another branch of a place
// to eat or drink on the list ("Primanti Bros. at PNC Park") counts for its
// stamp. The records themselves are never changed.
export function atStamps(stamps, outings) {
  const ids = new Set(stamps.map((s) => s.id));
  const chains = stamps.filter((s) => s.set === "eat" || s.set === "drink").map((stamp) => ({ stamp, key: venueKey(stamp.name) })).filter((c) => c.key);
  if (!chains.length) return outings;
  return outings.map((outing) => {
    const place = outing?.place;
    if (!place?.name || ids.has(place.id) || sameVenue(place, stamps)) return outing;
    const key = venueKey(place.name);
    const hit = chains.find((c) => (key === c.key || (c.key.includes(" ") && key.startsWith(`${c.key} `))) && km(place, c.stamp) <= 40);
    return hit ? { ...outing, place: { ...place, id: hit.stamp.id } } : outing;
  });
}
export const stampVisits = (stamps, outings) => matchVisits(stamps, atStamps(stamps, outings));

// Map entries nobody would set out for: "Unknown [38]", "Grocery", "custom",
// a bike-share stop filed under museums.
const PLAIN = new Set("bar cafe coffee restaurant grocery shop store park garden playground parklet amphitheater amphitheatre church museum gallery library kitchen custom field pitch".split(" "));
const tellingName = (name) => name.trim().length > 2 && !/\[\d+\]|^unknown|\b(station|estaci[oó]n|enterprises?|ltd|suppl(y|ies)|instruments?)\b|'s home$/i.test(name)
  && !PLAIN.has(name.trim().toLowerCase()) && !(/[a-z]/.test(name) && name === name.toLowerCase());

// No written guide for this town: 20 places from the nearby map guide, spread
// over kinds, the ones with a website or a photo first (a sign someone looks
// after them, and names that say nothing left out). Anywhere else you have been takes a slot from the end, so a
// visit always counts and the other numbers stay put.
export function nearbyAlbumPlaces(places, center, doneIds = new Set(), size = 20) {
  const cared = (p) => (p.website ? 0 : 1) + (p.mapPhoto || p.remotePhoto ? 0 : 1);
  const groups = new Map(), names = new Set();
  for (const place of places) {
    const group = venueGroup(place.category);
    if (!group || !place.name) continue;
    const name = normalizeName(place.name);
    if (names.has(name) || !tellingName(place.name)) continue;
    names.add(name);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(place);
  }
  for (const list of groups.values()) list.sort((a, b) => cared(a) - cared(b) || km(center, a) - km(center, b) || a.id.localeCompare(b.id));
  const queues = ["culture", "food", "outdoors", "coffee", "play", "drinks"].map((g) => [...(groups.get(g) || [])]), picked = [];
  while (picked.length < size && queues.some((q) => q.length)) for (const queue of queues) if (queue.length && picked.length < size) picked.push(queue.shift());
  const ids = new Set(picked.map((p) => p.id));
  let slot = picked.length - 1;
  for (const place of places) {
    if (!doneIds.has(place.id) || ids.has(place.id)) continue;
    while (slot >= 0 && doneIds.has(picked[slot].id)) slot--;
    if (slot < 0) break;
    picked[slot--] = place;
  }
  return picked.map((place, i) => ({ ...place, set: setOf(normalizeKind(place.category)), line: "", weight: 5, number: i + 1 }));
}

// One set of places for every screen: the album's own first, then the nearby
// guide without the venues the album already has. The album's record keeps its
// id and gains what the guide knows (photo, neighbourhood).
export function mergePlaces(stamps, guide) {
  if (!stamps.length) return guide;
  const taken = new Set(), ids = new Set(stamps.map((s) => s.id));
  const mine = stamps.map((stamp) => {
    const twin = guide.find((p) => p.id === stamp.id) || sameVenue(stamp, guide)?.place;
    if (!twin || taken.has(twin.id)) return stamp;
    taken.add(twin.id);
    return { ...twin, ...stamp, address: stamp.address || twin.address || "", website: stamp.website || twin.website || "" };
  });
  return [...mine, ...guide.filter((p) => !taken.has(p.id) && !ids.has(p.id))];
}

// Levels at 10, 25 and 50 stamps, and the whole album.
export const LEVEL_NAMES = ["Visitor", "Explorer", "Regular", "Local"];
export function levels(total) {
  return [...new Set([...[10, 25].filter((n) => n < total), total])].filter((n) => n > 0);
}
export function standing(done, total) {
  const marks = levels(total), level = marks.filter((n) => done >= n).length, complete = total > 0 && done >= total;
  return { done, total, marks, level, complete, next: complete ? null : marks[level], toNext: complete ? 0 : marks[level] - done,
    name: complete ? LEVEL_NAMES.at(-1) : LEVEL_NAMES[Math.min(level, LEVEL_NAMES.length - 2)] };
}
// The level a new stamp just reached, or null.
export function levelReached(before, after, total) {
  const hit = levels(total).filter((n) => before < n && after >= n).at(-1);
  return hit ? { at: hit, ...standing(after, total) } : null;
}

// What a visit does to the album: which stamp it fills and the count after.
export function stampEffect(stamps, outings, visit) {
  const others = outings.filter((o) => o.id !== visit.id);
  const before = stampVisits(stamps, others), after = stampVisits(stamps, [...others, visit]);
  const id = [...after.keys()].find((key) => !before.has(key));
  if (!id) return null;
  const stamp = stamps.find((s) => s.id === id), inSet = stamps.filter((s) => s.set === stamp.set);
  return { stamp, before: before.size, done: after.size, total: stamps.length, level: levelReached(before.size, after.size, stamps.length),
    set: { ...SETS.find((s) => s.id === stamp.set), done: inSet.filter((s) => after.has(s.id)).length, total: inSet.length } };
}
export function setCounts(stamps, states) {
  return SETS.map((set) => {
    const mine = stamps.filter((s) => s.set === set.id);
    return { ...set, total: mine.length, done: mine.filter((s) => states.get(s.id) === "done").length };
  }).filter((set) => set.total > 0);
}

// The next stamp to go for: what the city is known for, how close it is, what
// you saved, what you have liked, and sets nearly finished. `why` names the
// strongest reason in plain words.
export function nextStamps(stamps, states, { here = null, liked = new Map(), skip = [] } = {}) {
  const sets = new Map(setCounts(stamps, states).map((set) => [set.id, set]));
  const rows = stamps.filter((s) => states.get(s.id) !== "done" && !skip.includes(s.id)).map((stamp) => {
    const set = sets.get(stamp.set), left = set.total - set.done, away = here ? km(here, stamp) : null;
    const saved = states.get(stamp.id);
    const reasons = [
      [saved ? 7 : 0, saved === "planned" ? "You planned this one" : "You saved this one"],
      [away == null ? 0 : Math.max(0, 5 - away * 2), "Close to you"],
      [set.done > 0 && left <= 2 ? 4.5 - left : 0, left === 1 ? `Last one in ${set.name}` : `Two left in ${set.name}`],
      [Math.max(0, stamp.weight - 6), "One the city is known for"],
      [Math.max(0, (liked.get(stamp.set) || 0) * 2), `You keep loving ${set.name.toLowerCase()} spots`],
    ];
    const best = reasons.reduce((a, b) => (b[0] > a[0] ? b : a));
    const score = reasons.reduce((sum, [n]) => sum + n, 0) + stamp.weight * 0.4 - (away == null ? 0 : Math.min(away, 12) * 0.25);
    return { stamp, score, why: best[0] > 0 ? best[1] : "", km: away };
  });
  return rows.sort((a, b) => b.score - a.score || a.stamp.number - b.stamp.number);
}

// Where to point a phone-size map so most of the list is on it: the middle
// stamp's latitude and longitude, zoomed to hold the nearest 60 percent.
export function albumView(stamps) {
  if (!stamps.length) return null;
  const middle = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const center = { lat: middle(stamps.map((s) => s.lat)), lng: middle(stamps.map((s) => s.lng)) };
  const reach = Math.max(0.5, stamps.map((s) => km(center, s)).sort((a, b) => a - b)[Math.floor(stamps.length * 0.6)]);
  const zoom = Math.log2((78271.5 * Math.cos((center.lat * Math.PI) / 180) * 165) / (reach * 1000));
  return { center, zoom: Math.min(14, Math.max(11, zoom)) };
}
