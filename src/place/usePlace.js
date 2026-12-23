import { useMemo, useRef } from "react";
import { useApp } from "../app/AppContext";
import { atStamps } from "../album/album.js";
import { RANK_GROUPS, rankedVisits, rankGroup } from "../album/ranks.js";
import { matchVisits } from "../cityBoard.js";
import { makeSave } from "../saves";
import { planFor, saveForPlace } from "../tonight/tonightModel";

// Where you stand with one place, and what you can do about it, for its page
// and the map's card: {visit, been, photo, plan, save, state, went(), toggle()}.
export default function usePlace(place) {
  const { album, states, saves, outings, ranks, places, placeById, actions, toast } = useApp(), saving = useRef(false);
  const { visit, been, photo } = useMemo(() => visitsTo(place, album.stamps, outings, ranks), [place, album.stamps, outings, ranks]);
  // The save or plan behind this place, at any branch of it. One kept in
  // another city is not among the open city's states.
  const original = (hit) => (hit && outings.find((o) => o.id === hit.id)) || null;
  const plan = visit ? null : original(planFor({ place }, atStamps(album.stamps, outings), { places, placeById }));
  const save = visit || plan ? null : original(saveForPlace(place, atStamps(album.stamps, saves), places, placeById)) || saves.find((s) => s.place?.id === place.id) || null;
  const state = visit ? "done" : plan ? "planned" : save ? "saved" : states.get(place.id) || "";
  return {
    visit, been, photo, plan, save, state,
    went() { if (visit) actions.edit(visit); else if (plan || save) actions.visit(plan || save); else actions.saveVisit(place); },
    async toggle() {
      if (saving.current) return;
      saving.current = true;
      try { await (save ? actions.remove(save) : actions.put(makeSave({ place }))); } catch (error) { toast(error.message); }
      saving.current = false;
    },
  };
}

// What you have done here: the visit to show (the ranked one, else the latest),
// where it stands in words ("Been · #1 in food and drink"), and your own photo of the place.
function visitsTo(place, stamps, outings, ranks) {
  const ids = new Set(atStamps(stamps, outings).filter((o) => o.status === "visited" && matchVisits([place], [o]).size).map((o) => o.id));
  const mine = outings.filter((o) => ids.has(o.id)).sort((a, b) => b.visitDate.localeCompare(a.visitDate) || b.updatedAt.localeCompare(a.updatedAt));
  if (!mine.length) return { visit: null, been: "", photo: "" };
  const group = rankGroup(mine[0].place), rows = rankedVisits(ranks, outings, group), at = rows.findIndex((row) => ids.has(row.outing.id));
  return { visit: at < 0 ? mine[0] : rows[at].outing, been: at < 0 ? "Been" : `Been · #${at + 1} in ${RANK_GROUPS.find((g) => g.id === group).name.toLowerCase()}`, photo: mine.find((o) => o.photos.length)?.photos[0] || "" };
}
