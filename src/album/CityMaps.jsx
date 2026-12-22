// Every city you have been to, at its true spot on the map, with the places
// you went to standing over its name. You and Settings show it.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import Shape from "../shapes/Shape";
import { loadAlbum } from "./albumData.js";
import { cityOfVisit, openVisits, visitedCities } from "./cities.js";
import { cityMaps, cityView } from "./mapView.js";
import PageMap, { useBox } from "./PageMap";
import { PlacesMap } from "./SidePage";
import { cityFromList } from "../city/worldCities.js";
import "./cityMaps.css";

const CORNER = { w: 96, h: 66 }; // the corner "Map" stands in

// The cities, {id, name, center, count, places, ...} (visitedCities), and
// whether they are settled. A list that will not load still leaves its city
// on the map.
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
function useOpenTown() {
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

// How a city's places stand over its name: fewer to a row and larger while
// there are few. {w, up, down} is the room it takes around its own spot.
function pack(town) {
  const n = town.places.length, [size, across] = n <= 10 ? [24, 5] : n <= 24 ? [21, 8] : [16, 10], rows = Math.ceil(n / across);
  const lines = Math.ceil((town.name.length * 12.5) / 170);
  return { ...town, size, across, w: Math.max(96, Math.min(170, town.name.length * 12.5), Math.min(n, across) * (size + 3)), up: rows * (size + 3) + 14, down: lines * 20 + 14 };
}
// A journal that can't be read leaves no cities to show: then the open city's
// map stands here, as on the Journal, with nothing said about your visits.
export default function CityMaps({ towns }) {
  const { ready, journal } = useApp();
  return !ready && journal.storageError ? <PlacesMap places={NONE} /> : <TownMaps towns={towns} />;
}
const NONE = [];
function TownMaps({ towns }) {
  const been = towns.filter((t) => t.places.length), shown = useMemo(() => (been.length ? been : towns.filter((t) => t.open)), [towns]);
  const [ref, box] = useBox(), wide = !!box && box.h > 500 && innerWidth >= 900;
  const maps = useMemo(() => {
    if (!box) return [];
    const boxFor = (n) => ({ w: box.w, h: wide ? (n > 1 ? Math.max(220, box.h / 2) : box.h) : n > 1 ? 230 : 330 });
    return cityMaps(shown.map(pack), boxFor, CORNER).sort((a, b) => b.reduce((n, t) => n + t.places.length, 0) - a.reduce((n, t) => n + t.places.length, 0));
  }, [shown, box?.w, wide && box?.h, wide]);
  return (
    <div ref={ref} className={`map-page-map you-maps${maps.length > 1 ? " is-many" : ""}`}>
      {maps.map((group, i) => <Near key={group.map((t) => t.id).join()}><CityMap towns={group} first={!i} /></Near>)}
    </div>
  );
}
// A browser draws only so many maps at once, and takes the oldest away past
// that. So a map is there only while it is on the screen or close to it.
function Near({ children }) {
  const [node, ref] = useState(null), [near, setNear] = useState(false);
  useEffect(() => {
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "300px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return <div ref={ref} className="you-map">{near && children}</div>;
}
function CityMap({ towns, first }) {
  const openTown = useOpenTown();
  const viewFor = useCallback((box) => cityView(towns, box, first ? CORNER : null) || cityView(towns.slice(0, 1), box), [towns, first]);
  const covered = useCallback((toPixel, box) => [
    ...towns.map((t) => { const at = toPixel(t.center); return { x: at.x - t.w / 2, y: at.y - t.up, w: t.w, h: t.up + t.down }; }),
    ...(first ? [{ x: box.w - CORNER.w, y: 0, ...CORNER }] : []),
  ], [towns, first]);
  return (
    <PageMap viewFor={viewFor} covered={covered}>
      {(toPixel) => towns.map((town) => {
        const at = toPixel(town.center);
        return (
          <button key={town.id} type="button" className="you-town" style={{ left: at.x, top: at.y - town.up, width: town.w }} aria-label={`${town.name}, ${town.count}. Open its list`} onClick={() => openTown(town)}>
            <span className="you-shapes" style={{ maxWidth: town.across * (town.size + 3) }}>{town.places.map((p) => <Shape key={p.id} place={p} state="done" size={town.size} solid />)}</span>
            <span className="set you-name">{town.name}</span>
            <b>{town.count}</b>
          </button>
        );
      })}
    </PageMap>
  );
}
