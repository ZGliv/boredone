// A city's list: the finite set of places worth going to. Pure: no React, no
// storage, no network. A place on it is an ordinary place record (same id
// rules, same matching), so saves, visits and the map treat it like any other.
// In code the list is an "album" and its places "stamps", older names.
import { distanceM, matchVisits, normalizeName, sameVenue, venueKey } from "../cityBoard.js";
import { normalizeKind, venueGroup } from "../venues.js";
import { commonsPhoto, sitePhoto } from "../city/placePhotos.js";
import { countParts, partOf } from "./districts.js";
import { SETS, setOf } from "./kinds.js";

const km = (a, b) => distanceM(a, b) / 1000;

// index rows: [id, name, region, country, lat, lng, count, GeoNames id]
const rowPoint = (row) => ({ lat: row[4], lng: row[5] });
// The list for a picked city: its own by name (some guides centre a city far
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
// The list a visit belongs to when no city is open: the closest centre.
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
// A district the map names only in the script used there is left out: the app is
// in English, and a heading nobody can read says nothing.
// One it has in both keeps the words there are to read.
const OTHER = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;
const readable = (name = "") => { const left = name.split(" ").filter((word) => !OTHER.test(word)).join(" ").replace(/^[\s/–-]+|[\s/–-]+$/g, ""); return /\p{L}/u.test(left) ? left : ""; };
// So is a numbered block ("Barangay 12"), which is no name for a part of town.
const BLOCK = /^(Tổ dân phố|Khu phố|(Poblacion )?Barangay|Poblacion|Purok) [\dⅠ-Ⅻ]+(-\w)?$/i;
const entryUrl = (q) => `https://www.wikidata.org/wiki/${q}`;
// Other ids that count as a listed place: its own from when it was only on the
// map, and what the list joins in one ("Museums of Art and Natural History").
const alsoOf = (stamp) => [stamp.i, ...(stamp.also || [])].filter((q) => /^Q\d+$/.test(q)).map((q) => `wd:${q}`);
const stampPlace = (album, stamp) => ({
  id: `al:${album.id}:${stamp.i}`, name: stamp.n, category: stamp.k, kind: stamp.k, set: setOf(stamp.k),
  lat: stamp.lat, lng: stamp.lng, address: stamp.a || "", website: stamp.u || "", line: stamp.t || "", weight: stamp.s || 5,
  ...(stamp.p ? { mapPhoto: commonsPhoto(stamp.p) } : stamp.v && { mapPhoto: sitePhoto(stamp.v, stamp.u, stamp.n) }), district: BLOCK.test(stamp.h || "") ? "" : readable(stamp.h),
  also: alsoOf(stamp), ...(stamp.w && { title: stamp.w }),
  // A Wikipedia list credits each place's own article, a Wikidata list its
  // entry; a guide list its guide.
  ...(album.source === "wikidata" ? { source: "Wikidata", sourceUrl: entryUrl(stamp.i) } : album.source === "wikipedia" ? { source: "Wikipedia", sourceUrl: wikiUrl("wikipedia", stamp.w || stamp.n) } : { source: "Wikivoyage", sourceUrl: wikiUrl("wikivoyage", album.guide) }),
});
// The next best of a list, for "swap": places of the city like any other until
// one is put in.
export function sparePlaces(album, swaps = {}) {
  const on = new Set(albumPlaces(album, swaps).map((place) => place.id));
  return (album ? [...album.places, ...album.spares] : []).map((stamp) => stampPlace(album, stamp)).filter((place) => !on.has(place.id));
}
// The sights beyond the list (scripts/albums/more.mjs), each with a free photo:
// [Wikidata id, name, kind, lat, lng, photo, English Wikipedia title or ""].
export const morePlaces = (rows) => (Array.isArray(rows) ? rows : []).map(([q, name, kind, lat, lng, photo, title]) => ({
  id: `wd:${q}`, name, category: kind, kind, lat, lng, address: "", website: "", mapPhoto: commonsPhoto(photo), title,
  source: "Wikidata", sourceUrl: entryUrl(q),
}));
export const stampKey = (place) => place.id.split(":").slice(2).join(":");

// The list as this person has it. swaps: {key taken out: key put in}; a swap
// keeps the slot, so the numbers of the other places never move. One that would
// put a place on the list twice (it has joined the list since) is passed over.
export function albumPlaces(album, swaps = {}) {
  if (!album) return [];
  const all = new Map([...album.places, ...album.spares].map((stamp) => [stamp.i, stamp]));
  const swapped = (key) => { for (let hops = 0; swaps[key] && all.has(swaps[key]) && hops < 50; hops++) key = swaps[key]; return key; };
  const on = new Set(album.places.map((stamp) => stamp.i).filter((key) => swapped(key) === key));
  return album.places.map((stamp, slot) => {
    let key = swapped(stamp.i);
    if (key !== stamp.i && on.has(key)) key = stamp.i;
    on.add(key);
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

// Records seen from the list: a visit or save under another id of a listed
// place, or at another branch of a place to eat or drink on it ("Primanti Bros.
// at PNC Park"), counts for the place on it. The records themselves are never
// changed.
export function atStamps(stamps, outings) {
  const ids = new Set(stamps.map((s) => s.id));
  const chains = stamps.filter((s) => s.set === "eat" || s.set === "drink").map((stamp) => ({ stamp, key: venueKey(stamp.name) })).filter((c) => c.key);
  const also = new Map(stamps.flatMap((stamp) => (stamp.also || []).map((id) => [id, stamp])));
  if (!chains.length && !also.size) return outings;
  return outings.map((outing) => {
    const place = outing?.place;
    if (!place?.name || ids.has(place.id)) return outing;
    const key = venueKey(place.name), known = also.get(place.id);
    if (!known && sameVenue(place, stamps)) return outing;
    const hit = known || chains.find((c) => (key === c.key || (c.key.includes(" ") && key.startsWith(`${c.key} `))) && km(place, c.stamp) <= 40)?.stamp;
    return hit ? { ...outing, place: { ...place, id: hit.id } } : outing;
  });
}
export const stampVisits = (stamps, outings) => matchVisits(stamps, atStamps(stamps, outings));
// How many of the other places you have been to, by visits that count for none
// on the list.
export function visitedBeyond(stamps, places, outings) {
  const ids = new Set(stamps.map((s) => s.id));
  return matchVisits(places.filter((place) => !ids.has(place.id)), atStamps(stamps, outings).filter(({ place } = {}) => place && !ids.has(place.id) && !sameVenue(place, stamps))).size;
}

// Map entries nobody would set out for: "Unknown [38]", "Grocery", "custom",
// a bike-share stop filed under museums.
const PLAIN = new Set("bar cafe coffee restaurant grocery shop store park garden playground parklet amphitheater amphitheatre church museum gallery library kitchen custom field pitch".split(" "));
const tellingName = (name) => name.trim().length > 2 && !/\[\d+\]|^unknown|\b(station|estaci[oó]n|enterprises?|ltd|suppl(y|ies)|instruments?)\b|'s home$/i.test(name)
  && !PLAIN.has(name.trim().toLowerCase()) && !(/[a-z]/.test(name) && name === name.toLowerCase());

// No written list for this town: up to 20 places from the nearby map guide,
// spread over kinds, the ones with a website or a photo first (a sign someone
// looks after them, and names that say nothing left out). A short list beats a
// padded one: past the first 8 only those go in, with one bookshop at most, and
// places to eat and drink stay under 60 percent where there is anything else (or
// make it up to 5). Anywhere else you have been takes a slot from the end, so a
// visit always counts and the other numbers stay put.
const SURE = 8, LEAST = 5;
export function nearbyAlbumPlaces(places, center, doneIds = new Set(), size = 20) {
  const cared = (p) => (p.website ? 0 : 1) + (p.mapPhoto || p.remotePhoto ? 0 : 1);
  const groups = new Map(), names = new Set();
  for (const place of places) {
    const group = venueGroup(place.category);
    if (!group || !place.name || normalizeKind(place.category) === "bicycle_rental") continue;
    const name = normalizeName(place.name);
    if (names.has(name) || !tellingName(place.name)) continue;
    names.add(name);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(place);
  }
  // Cinemas, then bookshops, once the museums, galleries and theaters have had their turn.
  const late = (p) => ["cinema", "books"].indexOf(normalizeKind(p.category));
  for (const list of groups.values()) list.sort((a, b) => late(a) - late(b) || cared(a) - cared(b) || km(center, a) - km(center, b) || a.id.localeCompare(b.id));
  const eats = new Set(["food", "coffee", "drinks"]), onlyEats = [...groups.keys()].every((group) => eats.has(group));
  const queues = ["culture", "food", "outdoors", "coffee", "play", "drinks"].map((g) => [g, [...(groups.get(g) || [])]]), picked = [];
  let ate = 0, shelves = 0;
  const take = (group, queue) => {
    if (group === "culture" && shelves) while (normalizeKind(queue[0]?.category) === "books") queue.shift();
    const place = queue[0], others = picked.length - ate;
    if (!place || picked.length >= size || (picked.length >= SURE && cared(place) > 1)) return false;
    if (eats.has(group)) { if (!onlyEats && ate + 1 > Math.max(others * 1.5, LEAST - others)) return false; ate++; }
    if (normalizeKind(place.category) === "books") shelves++;
    return !!picked.push(queue.shift());
  };
  while (queues.map(([group, queue]) => take(group, queue)).some(Boolean));
  const ids = new Set(picked.map((p) => p.id));
  let slot = picked.length - 1;
  for (const place of places) {
    if (!doneIds.has(place.id) || ids.has(place.id)) continue;
    while (slot >= 0 && doneIds.has(picked[slot].id)) slot--;
    if (slot >= 0) picked[slot--] = place;
    else if (picked.length < size) picked.push(place);
    else break;
  }
  return picked.map((place, i) => ({ ...place, set: setOf(normalizeKind(place.category)), line: "", weight: 5, number: i + 1 }));
}

// One set of places for every screen: the list's own first, then the nearby
// guide without the venues the list already has. The list's record keeps its
// id and gains what the guide knows (photo, neighbourhood).
export function mergePlaces(stamps, guide) {
  if (!stamps.length) return guide;
  const taken = new Set(), ids = new Set(stamps.flatMap((s) => [s.id, ...(s.also || [])]));
  const mine = stamps.map((stamp) => {
    const twin = guide.find((p) => p.id === stamp.id) || sameVenue(stamp, guide)?.place;
    if (!twin || taken.has(twin.id)) return stamp;
    taken.add(twin.id);
    // The guide's own photo was looked over; a website's stands in for one.
    const mapPhoto = stamp.mapPhoto?.site ? twin.mapPhoto || stamp.mapPhoto : stamp.mapPhoto || twin.mapPhoto;
    return { ...twin, ...stamp, ...(mapPhoto && { mapPhoto }), address: stamp.address || twin.address || "", website: stamp.website || twin.website || "" };
  });
  return [...mine, ...guide.filter((p) => !taken.has(p.id) && !ids.has(p.id))];
}

// What a visit does to the list: which place it ticks off and the count after,
// of the list, of its set and of the part of town it is in, if that has a name.
export function stampEffect(stamps, outings, visit, parts = []) {
  const others = outings.filter((o) => o.id !== visit.id);
  const before = stampVisits(stamps, others), after = stampVisits(stamps, [...others, visit]);
  const id = [...after.keys()].find((key) => !before.has(key));
  if (!id) return null;
  const stamp = stamps.find((s) => s.id === id), inSet = stamps.filter((s) => s.set === stamp.set);
  const [part] = countParts([partOf(parts, id)].filter(Boolean), after);
  return { stamp, before: before.size, done: after.size, total: stamps.length, part, left: part ? part.places.filter((p) => !after.has(p.id)) : [],
    set: { ...SETS.find((s) => s.id === stamp.set), done: inSet.filter((s) => after.has(s.id)).length, total: inSet.length } };
}
// The one line said after a visit, and the place to offer with it: the last one
// left in that part of town.
export function visitNews(stamps, outings, visit, parts, name) {
  const effect = stampEffect(stamps, outings, visit, parts);
  if (!effect) return { text: stampVisits(stamps, [visit]).size ? "Saved" : "In your journal" };
  const { done, total, part, left } = effect;
  if (done === total) return { text: `That is all ${total} in ${name}` };
  if (part && !left.length) return { text: `That is all ${part.done} in ${part.within}` };
  if (part && left.length === 1) return { text: `One left in ${part.within}`, see: left[0] };
  if (part?.done > 1) return { text: `${part.done} of ${part.places.length} in ${part.within}` };
  return { text: `${done} of ${total} in ${name}` };
}
function setCounts(stamps, states) {
  return SETS.map((set) => {
    const mine = stamps.filter((s) => s.set === set.id);
    return { ...set, total: mine.length, done: mine.filter((s) => states.get(s.id) === "done").length };
  }).filter((set) => set.total > 0);
}

// Where to go next: what the city is known for, how close it is, what
// you saved, what you have liked, and sets nearly finished. `why` names the
// strongest reason in plain words. The best one left in each part of town you
// have begun comes before the rest, and says how many are left there (`part`);
// only that one, so asking for another leads on to somewhere else.
const BEGUN = 9;
export function nextStamps(stamps, states, { here = null, liked = new Map(), skip = [], parts = [] } = {}) {
  const sets = new Map(setCounts(stamps, states).map((set) => [set.id, set]));
  const rows = stamps.filter((s) => states.get(s.id) !== "done" && !skip.includes(s.id)).map((stamp) => {
    const set = sets.get(stamp.set), left = set.total - set.done, away = here ? km(here, stamp) : null;
    const saved = states.get(stamp.id);
    const reasons = [
      [saved ? 12 : 0, saved === "planned" ? "You planned this one" : "You saved this one"],
      [away == null ? 0 : Math.max(0, 5 - away * 2), "Close to you"],
      [set.done > 0 && left <= 2 ? 4.5 - left : 0, left === 1 ? `The last of ${set.all}` : `One of the last two ${set.all.replace(/^the /, "")}`],
      // Its own line says more, where it has one.
      [Math.max(0, stamp.weight - 6), stamp.line ? "" : "One the city is known for"],
      [Math.max(0, (liked.get(stamp.set)?.share || 0) * 2), `Because you loved ${liked.get(stamp.set)?.name}`],
    ];
    const best = reasons.reduce((a, b) => (b[0] > a[0] ? b : a));
    const score = reasons.reduce((sum, [n]) => sum + n, 0) + stamp.weight * 0.4 - (away == null ? 0 : Math.min(away, 12) * 0.25);
    return { stamp, score, why: best[0] > 0 ? best[1] : "", km: away, planned: saved === "planned" };
  });
  const byScore = (a, b) => b.score - a.score || a.stamp.number - b.stamp.number;
  rows.sort(byScore);
  for (const part of parts) {
    const left = part.places.length - part.done, first = part.area && part.done && rows.find((row) => part.places.some((p) => p.id === row.stamp.id));
    if (first) { first.score += BEGUN + part.done / part.places.length; first.part = `${left === 1 ? "One" : left} left in ${part.within}`; }
  }
  return rows.sort(byScore);
}

// Where to point a phone-size map so most of the list is on it: the middle
// place's latitude and longitude, zoomed to hold the nearest 60 percent.
export function albumView(stamps) {
  if (!stamps.length) return null;
  const middle = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const center = { lat: middle(stamps.map((s) => s.lat)), lng: middle(stamps.map((s) => s.lng)) };
  const reach = Math.max(0.5, stamps.map((s) => km(center, s)).sort((a, b) => a - b)[Math.floor(stamps.length * 0.6)]);
  const zoom = Math.log2((78271.5 * Math.cos((center.lat * Math.PI) / 180) * 165) / (reach * 1000));
  return { center, reach, zoom: Math.min(14, Math.max(9, zoom)) };
}
