// Ranking places against each other instead of giving stars: a visit with a
// verdict gets a spot in one order, best first, by you saying which of two you
// liked more (compare.js), and you can move it yourself. Pure.
//
// ranks: {food: {5: [visit ids, best first], 3: [], 1: []}, go: {...}}

import { distanceM } from "../cityBoard.js";
import { normalizeKind, venueGroup } from "../venues.js";
import { setOf } from "./kinds.js";

export const RANK_GROUPS = [{ id: "food", name: "Food and drink" }, { id: "go", name: "Places to go" }];
const visited = (o) => o.status === "visited" && o.place && tierOf(o.rating) > 0;
// The verdict a rating belongs to: 5 loved it, 3 fine, 1 not again, 0 none.
// Older records may hold a 4 or a 2.
export const tierOf = (rating) => (rating >= 4 ? 5 : rating === 3 ? 3 : rating > 0 ? 1 : 0);

export function rankGroup(place) {
  const kind = normalizeKind(place?.category);
  return ["food", "drinks", "coffee"].includes(venueGroup(kind)) || ["eat", "drink"].includes(setOf(kind)) ? "food" : "go";
}

// Two visits to one place: the same record, or the same name in the same
// town. Two towns may each have a Chinatown.
const nameOf = (o) => o.place.name.trim().toLowerCase(), located = (o) => Number.isFinite(o.place.lat) && Number.isFinite(o.place.lng);
const alike = (a, b) => a.place.id === b.place.id || (nameOf(a) === nameOf(b) && (!located(a) || !located(b) || distanceM(a.place, b.place) < 40000));
// What is left once these are skipped: none of the visits to their places.
export const without = (outings, skipped) => outings.filter((o) => !skipped.some((s) => s.id === o.id || (o.place && alike(s, o))));
function onePerPlace(rows, taken = []) {
  const seen = [...taken];
  return rows.filter(({ outing }) => { if (seen.some((o) => alike(o, outing))) return false; seen.push(outing); return true; });
}

// Been twice, said two things: the newest one speaks for the place, so a
// visit you have since changed your mind about drops out.
function stillMeant(outings) {
  const newest = [];
  return outings.filter(visited).sort((a, b) => (b.visitDate || "").localeCompare(a.visitDate || "") || (b.createdAt || "").localeCompare(a.createdAt || ""))
    .filter((o) => { const last = newest.find((n) => alike(n, o)); if (!last) newest.push(o); return !last || tierOf(last.rating) === tierOf(o.rating); });
}

// A newer visit to the same place says something else, so this one has no spot.
export function overruled(outings, visit) {
  return tierOf(visit.rating) > 0 && !stillMeant([...outings.filter((o) => o.id !== visit.id), visit]).includes(visit);
}

// One verdict's visits: those with a spot, in your order, then those still
// waiting for one, newest first. The only place with its verdict has nothing to
// be put in order with, so it has its spot. Deleted, unrated and re-rated
// visits drop out.
function sorted(ranks, outings, group, tier) {
  const live = new Map(outings.filter((o) => visited(o) && tierOf(o.rating) === tier && rankGroup(o.place) === group).map((o) => [o.id, o]));
  const placed = [];
  for (const id of ranks?.[group]?.[tier] || []) if (live.has(id)) { placed.push(live.get(id)); live.delete(id); }
  const waiting = [...live.values()].sort((a, b) => b.visitDate.localeCompare(a.visitDate) || a.id.localeCompare(b.id));
  return !placed.length && onePerPlace(waiting.map((outing) => ({ outing }))).length === 1 ? { placed: waiting, waiting: [] } : { placed, waiting };
}
export function rankOrder(ranks, outings, group, tier) {
  const { placed, waiting } = sorted(ranks, outings, group, tier);
  return [...placed, ...waiting];
}

// The placed visits with a visit's verdict, and which of them is its own: itself,
// else an earlier visit there. -1 when there is neither.
function standing(ranks, outings, visit) {
  const tier = tierOf(visit.rating), order = tier ? sorted(ranks, outings, rankGroup(visit.place), tier).placed : [];
  const own = order.findIndex((o) => o.id === visit.id);
  return { order, mine: own < 0 ? order.findIndex((o) => alike(o, visit)) : own };
}
// Choosing a spot: the other places in a visit's group that have one, best
// first, one row per place, and the order after putting the visit before row `at`.
// Where every other place with its verdict is still waiting, the newest of them
// is a row too: it is the one to compare with, and gets its spot by the answer.
export function rankRows(ranks, outings, visit) {
  const group = rankGroup(visit.place), others = stillMeant(outings).filter((o) => o.id !== visit.id && !alike(o, visit));
  const { order, mine } = standing(ranks, outings, visit);
  return onePerPlace([5, 3, 1].flatMap((tier) => {
    const { placed, waiting } = sorted(ranks, others, group, tier), own = tier === tierOf(visit.rating);
    // With a spot of its own already, there is nothing to ask the others for.
    const rows = own && mine >= 0 ? order.filter((o) => others.includes(o)) : own && !placed.length ? waiting.slice(0, 1) : placed;
    return rows.map((outing) => ({ outing, tier }));
  }));
}
// Where a visit stands among those rows, or null when it has no spot.
export function spotOf(ranks, outings, visit) {
  const tier = tierOf(visit.rating), { order, mine } = standing(ranks, outings, visit);
  if (mine < 0) return null;
  const before = new Set(order.slice(0, mine).map((o) => o.id));
  return rankRows(ranks, outings, visit).filter((r) => r.tier > tier || before.has(r.outing.id)).length;
}
// Where a verdict puts a place before anything is asked: the middle of the ones
// you said the same about, so below the better ones when there are none.
export function openingSpot(rows, rating) {
  const tier = tierOf(rating), start = rows.filter((r) => r.tier > tier).length;
  return start + (rows.filter((r) => r.tier === tier).length >> 1);
}
// The verdict that fits a spot: unchanged while it can be, else a neighbour's.
export function verdictAt(rows, at, rating) {
  const tier = tierOf(rating), above = rows[at - 1]?.tier ?? 5, below = rows[at]?.tier ?? 1;
  return tier <= above && tier >= below ? rating : tier > above ? above : below;
}
// Only this place gets a spot: the ones still waiting go on waiting.
//   among: the visits it was compared with, when some were skipped
export function placeAt(ranks, outings, visit, at, among = outings) {
  const group = rankGroup(visit.place), tier = tierOf(visit.rating), rows = rankRows(ranks, among, visit).map((r, i) => ({ ...r, i })).filter((r) => r.tier === tier);
  // An earlier visit to the same place follows this one: the newest word counts.
  const others = rankOrder(ranks, outings, group, tier).filter((o) => o.id !== visit.id), again = others.filter((o) => alike(o, visit)).map((o) => o.id);
  const had = ranks?.[group]?.[tier] || [], order = others.map((o) => o.id).filter((id) => had.includes(id) && !again.includes(id));
  // The one it was compared with may have had its spot by being alone, or none.
  for (const { outing } of rows) if (!order.includes(outing.id)) order.push(outing.id);
  const next = rows.find((r) => r.i >= at), spot = next ? order.indexOf(next.outing.id) : order.length;
  order.splice(spot, 0, visit.id, ...again);
  const out = {};
  for (const { id } of RANK_GROUPS) out[id] = Object.fromEntries([5, 3, 1].map((t) => [t, (ranks?.[id]?.[t] || []).filter((x) => x !== visit.id)]));
  out[group][tier] = order;
  return out;
}

// The order in a backup, added after the one here: a visit placed here keeps
// its spot. ids: Map of a visit's id in the file -> the one it was given here.
export function mergeRanks(ranks, kept, ids = new Map()) {
  const list = (from, id, tier) => (Array.isArray(from?.[id]?.[tier]) ? from[id][tier].filter((x) => typeof x === "string") : []);
  return Object.fromEntries(RANK_GROUPS.map(({ id }) => [id, Object.fromEntries([5, 3, 1].map((tier) => [tier,
    [...new Set([...list(ranks, id, tier), ...list(kept, id, tier).map((x) => ids.get(x) || x)])]]))]));
}

// Those rows, best first, numbered from 1 as far as the order is known: one
// still waiting for its spot has rank null, and so has every one you liked less,
// or the only "Not again" would be #1 above three you loved.
export function numbered(rows) {
  let rank = 0, known = true;
  return rows.map((row) => { known &&= row.placed; return { ...row, rank: known ? ++rank : null }; });
}
// Every rated place, best first: {outing, tier, placed, rank}. One still waiting
// for its spot is not placed, and stands below the others with its verdict.
export function rankedVisits(ranks, outings, group) {
  const meant = stillMeant(outings);
  // A place visited twice keeps its best spot.
  return numbered(onePerPlace([5, 3, 1].flatMap((tier) => { const { placed, waiting } = sorted(ranks, meant, group, tier); return [...placed.map((outing) => ({ outing, tier, placed: true })), ...waiting.map((outing) => ({ outing, tier, placed: false }))]; })));
}
// The visits still waiting for a spot, a group and a verdict at a time.
export const unplaced = (ranks, outings) => RANK_GROUPS.flatMap(({ id }) => rankedVisits(ranks, outings, id)).filter((row) => !row.placed).map((row) => row.outing);
// Your order in each group (rankedVisits), and where a visit's place stands in
// its own: {rank, among: "food and drink"}, or null.
export function standings(ranks, outings) {
  const groups = Object.fromEntries(RANK_GROUPS.map(({ id }) => [id, rankedVisits(ranks, outings, id)]));
  const spot = (outing) => {
    if (!outing?.place) return null;
    const group = RANK_GROUPS.find((g) => g.id === rankGroup(outing.place)), rank = groups[group.id].find((row) => alike(row.outing, outing))?.rank;
    return rank ? { rank, among: group.name.toLowerCase() } : null;
  };
  return { groups, spot };
}

// The numbers there will be once a visit is kept at `at`: Map visit id -> its
// number, or null (rankedVisits).
export function numbersAt(ranks, outings, visit, at) {
  const kept = { ...visit, status: "visited" };
  return new Map(rankedVisits(placeAt(ranks, outings, kept, at), [kept, ...outings.filter((o) => o.id !== kept.id)], rankGroup(kept.place)).map((row) => [row.outing.id, row.rank]));
}

// How much of each kind of place you have loved, -1 to 1, and the last one
// you did: Map set id -> {share, name}.
export function likedSets(outings) {
  const sums = new Map();
  for (const o of outings) {
    const tier = o.status === "visited" && o.place ? tierOf(o.rating) : 0;
    if (!tier) continue;
    const set = setOf(normalizeKind(o.place.category)), row = sums.get(set) || [0, 0, null];
    const newer = tier === 5 && (!row[2] || (o.visitDate || "") > (row[2].visitDate || ""));
    sums.set(set, [row[0] + (tier - 3) / 2, row[1] + 1, newer ? o : row[2]]);
  }
  return new Map([...sums].map(([set, [sum, n, last]]) => [set, { share: sum / (n + 1), name: last?.place.name || "" }]));
}
