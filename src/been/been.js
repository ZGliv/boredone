// "Where have you been?": the records a pass of ticks makes, and how to take
// them back. Pure.
import { atStamps } from "../album/album.js";
import { placeForOuting } from "../city/cityPlaces.js";
import { LONG_AGO, makeOuting, validateOuting } from "../model.js";

// rows: [{place, rating}], rating 0 when nothing was said. A place you had saved,
// or planned for no day, becomes the visit and keeps its source; one already
// visited is passed over. Returns the journal after, how many visits that made,
// and undo(outings): the journal without them, on whatever has changed since.
export function markBeen(outings, rows, { stamps, places, placeById }) {
  const seen = atStamps(stamps, outings), stamp = new Date().toISOString();
  const at = new Map();
  outings.forEach((o, i) => { const id = placeForOuting(seen[i], places, placeById)?.id; if (id) at.set(id, [...(at.get(id) || []), o]); });
  const made = [], was = new Map(), gone = [];
  for (const { place, rating } of rows) {
    const mine = at.get(place.id) || [];
    if (mine.some((o) => o.status === "visited")) continue;
    const met = mine.filter((o) => o.status === "saved" || (o.status === "planned" && !o.planDate)), kept = met.find((o) => o.source) || met[0];
    const visit = validateOuting({ ...(kept || makeOuting(place)), status: "visited", visitDate: LONG_AGO, rating, updatedAt: stamp });
    made.push(visit);
    if (kept) was.set(kept.id, kept);
    gone.push(...met.filter((o) => o !== kept));
  }
  const by = new Map(made.map((o) => [o.id, o])), dropped = new Set(gone);
  return {
    made: made.length,
    outings: [...made.filter((o) => !was.has(o.id)), ...outings.filter((o) => !dropped.has(o)).map((o) => by.get(o.id) || o)],
    undo(now) {
      const again = new Date().toISOString();
      const left = now.flatMap((o) => (by.get(o.id)?.updatedAt !== o.updatedAt ? [o] : was.has(o.id) ? [{ ...was.get(o.id), updatedAt: again }] : []));
      // An account never takes a deleted id back, so these come back as new ones.
      return [...left, ...gone.map((o) => ({ ...o, id: crypto.randomUUID(), updatedAt: again }))];
    },
  };
}
