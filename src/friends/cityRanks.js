// Your ranking a city at a time. Pure.
import { numbered, RANK_GROUPS } from "../album/ranks.js";

export const LEAST = 3;
// Typed in by hand: it may be a friend's kitchen, so it goes nowhere by itself.
export const isTyped = ({ place }) => place.source === "You" || place.id.startsWith("manual-");

// groups: standings().groups; townOf(outing) -> {key, name, city} or null.
// -> {towns: [{key, name, city, ranked}], keyOf: visit id -> its town's key},
// the open city first, then by your last visit. ranked counts what could be sent
// (toSend).
export function rankTowns(groups, townOf, openKey) {
  const towns = new Map(), keyOf = new Map();
  for (const { outing } of RANK_GROUPS.flatMap(({ id }) => groups[id])) {
    const town = townOf(outing);
    keyOf.set(outing.id, town?.key || "");
    if (!town) continue;
    if (!towns.has(town.key)) towns.set(town.key, { ...town, ranked: 0, last: "" });
    const row = towns.get(town.key);
    if (outing.visitDate > row.last) row.last = outing.visitDate;
  }
  for (const town of towns.values()) town.ranked = RANK_GROUPS.flatMap(({ id }) => renumber(groups[id], ({ outing }) => keyOf.get(outing.id) === town.key && !isTyped(outing))).filter((row) => row.rank).length;
  return { towns: [...towns.values()].sort((a, b) => (b.key === openKey) - (a.key === openKey) || b.last.localeCompare(a.last)), keyOf };
}

// One group's rows, those that are kept, numbered from 1 again. What waits in
// another city holds no number back here.
export const renumber = (rows, kept) => numbered(rows.filter(kept));

// What there is to send of a town, group by group, best first: only what has a
// number. The first `most` of them, as deep into one group as into the other.
export function toSend(groups, kept, most) {
  const all = RANK_GROUPS.map(({ id, name }) => ({ id, name, rows: renumber(groups[id], kept).filter((row) => row.rank) }));
  let deep = most;
  while (all.reduce((sum, { rows }) => sum + Math.min(rows.length, deep), 0) > most) deep--;
  return all.map((group) => ({ ...group, rows: group.rows.slice(0, deep) })).filter((group) => group.rows.length);
}
