// Ranking places against each other instead of giving stars. After "How was
// it", a few "better or worse than X?" questions find a visit's spot among the
// ones with the same verdict. Pure.
//
// ranks: {food: {5: [visit ids, best first], 3: [], 1: []}, go: {...}}

import { normalizeKind, venueGroup } from "../venues.js";
import { setOf } from "./kinds.js";

export const RANK_GROUPS = [{ id: "food", name: "Food & drink" }, { id: "go", name: "Places to go" }];
const BANDS = { 5: [6.7, 10], 3: [3.4, 6.6], 1: [0.5, 3.3] };
const tierOf = (rating) => (rating >= 4 ? 5 : rating === 3 ? 3 : rating > 0 ? 1 : 0);

export function rankGroup(place) {
  const kind = normalizeKind(place?.category);
  return ["food", "drinks", "coffee"].includes(venueGroup(kind)) || ["eat", "drink"].includes(setOf(kind)) ? "food" : "go";
}

// The order as it stands: compared visits first, then rated ones never
// compared (newest first). Deleted, unrated and re-rated visits drop out.
export function rankOrder(ranks, outings, group, tier) {
  const live = new Map(outings.filter((o) => o.status === "visited" && o.place && tierOf(o.rating) === tier && rankGroup(o.place) === group).map((o) => [o.id, o]));
  const order = [];
  for (const id of ranks?.[group]?.[tier] || []) if (live.has(id)) { order.push(live.get(id)); live.delete(id); }
  return [...order, ...[...live.values()].sort((a, b) => b.visitDate.localeCompare(a.visitDate) || a.id.localeCompare(b.id))];
}

// A visit's comparisons, as a binary search. `against` is the place to ask
// about, or null when the spot is found.
export function startRanking(ranks, outings, visit) {
  const tier = tierOf(visit.rating);
  if (!tier || !visit.place) return null;
  const group = rankGroup(visit.place), name = (o) => o.place.name.trim().toLowerCase();
  const others = rankOrder(ranks, outings, group, tier).filter((o) => o.id !== visit.id);
  // Going back to the same place is not a new contest.
  const pool = others.filter((o) => name(o) !== name(visit));
  return ask({ group, tier, visitId: visit.id, others, pool, lo: 0, hi: pool.length });
}
function ask(state) {
  const mid = (state.lo + state.hi) >> 1;
  return { ...state, mid, against: state.lo < state.hi ? state.pool[mid] : null };
}
export const answerRanking = (state, better) => ask({ ...state, ...(better ? { hi: state.mid } : { lo: state.mid + 1 }) });

export function finishRanking(ranks, state) {
  const before = state.pool[state.lo], at = before ? state.others.indexOf(before) : state.others.length;
  const order = state.others.map((o) => o.id);
  order.splice(at, 0, state.visitId);
  // One visit has one spot, whatever its earlier verdict was.
  const next = {};
  for (const { id } of RANK_GROUPS) next[id] = Object.fromEntries([5, 3, 1].map((t) => [t, (ranks?.[id]?.[t] || []).filter((x) => x !== state.visitId)]));
  next[state.group][state.tier] = order;
  return next;
}

// Every ranked visit with a score out of 10, best first. The score is only
// where it sits in its band, so it moves as you rank more places.
export function rankedVisits(ranks, outings, group) {
  const rows = [];
  for (const tier of [5, 3, 1]) {
    const order = rankOrder(ranks, outings, group, tier), [low, high] = BANDS[tier];
    order.forEach((outing, i) => rows.push({ outing, score: Math.round((high - ((high - low) * i) / order.length) * 10) / 10 }));
  }
  // A place visited twice keeps its best spot.
  const seen = new Set();
  return rows.filter(({ outing }) => { const key = outing.place.id; if (seen.has(key)) return false; seen.add(key); return true; });
}

// How much of each album set you have loved, -1 to 1.
export function likedSets(outings) {
  const sums = new Map();
  for (const o of outings) {
    const tier = o.status === "visited" && o.place ? tierOf(o.rating) : 0;
    if (!tier) continue;
    const set = setOf(normalizeKind(o.place.category)), row = sums.get(set) || [0, 0];
    sums.set(set, [row[0] + (tier - 3) / 2, row[1] + 1]);
  }
  return new Map([...sums].map(([set, [sum, n]]) => [set, sum / (n + 1)]));
}
