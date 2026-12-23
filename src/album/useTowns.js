// The cities you have been to, and how to open one. You and Settings count
// from it.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import { cityFromList } from "../city/worldCities.js";
import { loadAlbum } from "./albumData.js";
import { cityOfVisit, openVisits, visitedCities } from "./cities.js";

// The cities, {id, name, center, count, places, ...} (visitedCities), and
// whether they are settled. A list that will not load still leaves its city.
export function useTowns() {
  const { album, city, outings, done, cities, ready } = useApp();
  const open = useMemo(() => openVisits(album, done), [album.id, album.stamps, done]);
  const where = useMemo(() => new Map(done.map((o) => [o.id, open.has(o.id) ? null : cityOfVisit(o, album.index, cities)])), [done, open, album.index, cities]);
  const wanted = [...new Set([...where.values()].filter((c) => c?.row && c.id !== album.id).map((c) => c.id))].sort().join("|");
  const [files, setFiles] = useState({ for: null, lists: new Map() });
  useEffect(() => {
    let live = true;
    const ids = wanted ? wanted.split("|") : [];
    Promise.all(ids.map((id) => loadAlbum(id).then((file) => [id, file], () => [id, null]))).then((lists) => { if (live) setFiles({ for: wanted, lists: new Map(lists) }); });
    return () => { live = false; };
  }, [wanted]);
  const settled = ready && album.status !== "loading" && files.for === wanted;
  const towns = useMemo(() => (settled ? visitedCities({ album, city, done, where, lists: files.lists, outings }) : []), [settled, album, city, done, where, files, outings]);
  return { towns, settled };
}

// Makes one of them the open city and goes to its list.
export function useOpenTown() {
  const { album, cities, setCityId, navigate } = useApp();
  return (town) => {
    if (!town.open) {
      const row = album.index?.find((r) => r[0] === town.id), listed = row && cityFromList(row, album.index);
      const city = cities.find((c) => c.name === town.name && c.center && Math.abs(c.center.lat - town.center.lat) < 0.5) || cities.find((c) => c.id === (listed?.id || town.id)) || listed;
      if (city) setCityId(city);
    }
    navigate("list");
  };
}
