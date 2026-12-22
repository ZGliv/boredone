import React, { useMemo, useSyncExternalStore } from "react";
import { distanceM } from "../cityBoard.js";
import { useApp } from "../app/AppContext";
import { PageHead } from "../ui";
import ListMap from "./ListMap";
import MapCredit from "./MapCredit";
import "./placeLine.css";

const wide = () => matchMedia("(min-width: 900px)");
export const useWide = () => useSyncExternalStore((changed) => { const query = wide(); query.addEventListener("change", changed); return () => query.removeEventListener("change", changed); }, () => wide().matches);

// Saved, Journal and Settings: a page of words, with the map beside it on a
// wide screen. On a phone the map comes in only where an empty page would
// leave bare land.
//   map: what stands there; empty: nothing is on the page yet; credit: false
//   when the page itself says whose map it is
export default function SidePage({ title, map, empty = false, credit = true, children }) {
  const side = useWide(), shown = side || empty;
  return (
    <div className={`map-page side-page${empty ? " is-empty" : ""}`}>
      {shown && map}
      <div className="map-page-side">
        <PageHead title={title} back={["you", "You"]} />
        {children}
        {side && credit && <MapCredit />}
      </div>
    </div>
  );
}

// These places on the map, in the open city if any are, else around the first
// one. With none, the open city's list, all still to go to.
const REACH = 40000;
export function PlacesMap({ places, state }) {
  const { album, city } = useApp();
  const drawn = useMemo(() => {
    const spots = places.filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng)), home = album.center || city.center;
    const near = (at) => (at ? spots.filter((p) => distanceM(at, p) < REACH) : []), here = near(home);
    return [...new Map((here.length ? here : near(spots[0])).map((p) => [p.id, p])).values()];
  }, [places, album.center?.lat, city.center?.lat]);
  const states = useMemo(() => new Map(drawn.map((p) => [p.id, state])), [drawn, state]);
  return <ListMap places={drawn.length ? drawn : album.stamps} states={states} center={album.center || city.center} />;
}
