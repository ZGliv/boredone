// Your ranking a city at a time. Pure.
import { RANK_GROUPS } from "../album/ranks.js";

export const LEAST = 3;
// Typed in by hand: it may be a friend's kitchen, so it goes nowhere by itself.
export const isTyped = ({ place }) => place.source === "You" || place.id.startsWith("manual-");

// groups: standings().groups; townOf(outing) -> {key, name, city} or null.
// -> {towns: [{key, name, city, ranked}], keyOf: visit id -> its town's key},
// the open city first, then by your last visit. ranked counts what could be sent.
export function rankTowns(groups, townOf, openKey) {
  const towns = new Map(), keyOf = new Map();
  for (const { outing, rank } of RANK_GROUPS.flatMap(({ id }) => groups[id])) {
    const town = townOf(outing);
    keyOf.set(outing.id, town?.key || "");
    if (!town) continue;
    if (!towns.has(town.key)) towns.set(town.key, { ...town, ranked: 0, last: "" });
    const row = towns.get(town.key);
    if (rank && !isTyped(outing)) row.ranked++;
    if (outing.visitDate > row.last) row.last = outing.visitDate;
  }
  return { towns: [...towns.values()].sort((a, b) => (b.key === openKey) - (a.key === openKey) || b.last.localeCompare(a.last)), keyOf };
}

// One group's rows, those that are kept, numbered from 1 again. One still
// waiting for its spot goes on without a number.
export function renumber(rows, kept) {
  let rank = 0;
  return rows.filter(kept).map((row) => ({ ...row, rank: row.rank ? ++rank : null }));
}

// What there is to send of a town, group by group, best first: only what has a
// spot. The first `most` of them, as deep into one group as into the other.
export function toSend(groups, kept, most) {
  const all = RANK_GROUPS.map(({ id, name }) => ({ id, name, rows: renumber(groups[id], (row) => row.rank && kept(row)) }));
  let deep = most;
  while (all.reduce((sum, { rows }) => sum + Math.min(rows.length, deep), 0) > most) deep--;
  return all.map((group) => ({ ...group, rows: group.rows.slice(0, deep) })).filter((group) => group.rows.length);
}
