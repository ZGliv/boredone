import { useMemo } from "react";
import { useApp } from "../app/AppContext";
import { standings } from "../album/ranks.js";
import { placeForOuting } from "../city/cityPlaces.js";
import { townOf, useLooks } from "../place/looks.js";
import { rankTowns } from "./cityRanks.js";

// Your ranking, and the cities in it (rankTowns), none before it is known which
// city each visit was in. For You, and for sending one.
export default function useCityRanks() {
  const { album, cities, city, done, outings, placeById, places, ranks } = useApp(), lookOf = useLooks(done);
  const { groups } = useMemo(() => standings(ranks, outings), [ranks, outings]);
  const { towns, keyOf } = useMemo(() => rankTowns(album.index ? groups : { food: [], go: [] },
    // One typed by its name alone is where the list knows it.
    (outing) => townOf(outing, { index: album.index, cities }) || (placeForOuting(outing, places, placeById) ? { key: album.id, name: album.name, city } : null), album.id),
  [groups, album.index, album.id, places, placeById, city, lookOf]);
  return { groups, towns, keyOf };
}
