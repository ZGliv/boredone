// Ranking places against each other instead of giving stars: every visit with a
// verdict has a spot in one order, best first, and you move it yourself. Pure.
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

export function ordinal(n) {
  const tens = n % 100, ones = n % 10;
  return `${n}${tens > 10 && tens < 14 ? "th" : ones === 1 ? "st" : ones === 2 ? "nd" : ones === 3 ? "rd" : "th"}`;
}

// Two visits to one place: the same record, or the same name in the same
// town. Two towns may each have a Chinatown.
const nameOf = (o) => o.place.name.trim().toLowerCase(), located = (o) => Number.isFinite(o.place.lat) && Number.isFinite(o.place.lng);
const alike = (a, b) => a.place.id === b.place.id || (nameOf(a) === nameOf(b) && (!located(a) || !located(b) || distanceM(a.place, b.place) < 40000));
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

// The order as it stands: placed visits first, then rated ones never placed
// (newest first). Deleted, unrated and re-rated visits drop out.
export function rankOrder(ranks, outings, group, tier) {
  const live = new Map(outings.filter((o) => visited(o) && tierOf(o.rating) === tier && rankGroup(o.place) === group).map((o) => [o.id, o]));
  const order = [];
  for (const id of ranks?.[group]?.[tier] || []) if (live.has(id)) { order.push(live.get(id)); live.delete(id); }
  return [...order, ...[...live.values()].sort((a, b) => b.visitDate.localeCompare(a.visitDate) || a.id.localeCompare(b.id))];
}

// Choosing a spot by hand: the others in a visit's group, best first, one row
// per place, and the order after putting the visit before row `at`.
export function rankRows(ranks, outings, visit) {
  const group = rankGroup(visit.place), meant = stillMeant(outings);
  return onePerPlace([5, 3, 1].flatMap((tier) => rankOrder(ranks, meant, group, tier).map((outing) => ({ outing, tier }))).filter((r) => r.outing.id !== visit.id), [visit]);
}
// Where a visit stands among those rows: its own spot, else the one an earlier
// visit there got for the same verdict. Null when there is neither.
export function spotOf(ranks, outings, visit) {
  const tier = tierOf(visit.rating), order = tier ? rankOrder(ranks, outings, rankGroup(visit.place), tier) : [];
  const own = order.findIndex((o) => o.id === visit.id), mine = own < 0 ? order.findIndex((o) => alike(o, visit)) : own;
  if (mine < 0) return null;
  const before = new Set(order.slice(0, mine).map((o) => o.id));
  return rankRows(ranks, outings, visit).filter((r) => r.tier > tier || before.has(r.outing.id)).length;
}
// Where a verdict puts a place that has not been moved: the middle of the
// ones you said the same about.
export function openingSpot(rows, rating) {
  const tier = tierOf(rating), start = rows.filter((r) => r.tier > tier).length;
  return start + (rows.filter((r) => r.tier === tier).length >> 1);
}
// The verdict that fits a spot: unchanged while it can be, else a neighbour's.
export function verdictAt(rows, at, rating) {
  const tier = tierOf(rating), above = rows[at - 1]?.tier ?? 5, below = rows[at]?.tier ?? 1;
  return tier <= above && tier >= below ? rating : tier > above ? above : below;
}
export function placeAt(ranks, outings, visit, at) {
  const group = rankGroup(visit.place), tier = tierOf(visit.rating), rows = rankRows(ranks, outings, visit);
  // An earlier visit to the same place follows this one: the newest word counts.
  const others = rankOrder(ranks, outings, group, tier).filter((o) => o.id !== visit.id), again = others.filter((o) => alike(o, visit)).map((o) => o.id);
  const order = others.map((o) => o.id).filter((id) => !again.includes(id));
  const next = rows.slice(at).find((r) => r.tier === tier), spot = next ? order.indexOf(next.outing.id) : order.length;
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

// Every ranked visit, best first.
export function rankedVisits(ranks, outings, group) {
  const rows = [], meant = stillMeant(outings);
  for (const tier of [5, 3, 1]) for (const outing of rankOrder(ranks, meant, group, tier)) rows.push({ outing });
  // A place visited twice keeps its best spot.
  return onePerPlace(rows);
}
// Your order in each group, and where a visit's place stands in its own:
// {rank, among: "food and drink"}, or null.
export function standings(ranks, outings) {
  const groups = Object.fromEntries(RANK_GROUPS.map(({ id }) => [id, rankedVisits(ranks, outings, id).map((row) => row.outing)]));
  const spot = (outing) => {
    if (!outing?.place) return null;
    const group = RANK_GROUPS.find((g) => g.id === rankGroup(outing.place)), at = groups[group.id].findIndex((o) => alike(o, outing));
    return at < 0 ? null : { rank: at + 1, among: group.name.toLowerCase() };
  };
  return { groups, spot };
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
