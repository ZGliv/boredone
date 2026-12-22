// The list: every place of the open city, one per line, by the part of town
// it is in, under a piece of the map that shows where they all are.
import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import useHashTarget from "../app/useHashTarget";
import { distanceM } from "../cityBoard.js";
import { districts } from "../album/districts.js";
import { SETS } from "../album/kinds.js";
import { standings } from "../album/ranks.js";
import ListMap from "../album/ListMap";
import PlaceLine from "../album/PlaceLine";
import MapCredit from "../album/MapCredit";
import useHere from "../tonight/useHere";
import { Choice, SegmentedControl, Word } from "../ui";
import "./ListPage.css";

const CityPanel = lazy(() => import("../city/CityPanel"));
const LICENCE = <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>;

export default function ListPage() {
  const { album, states, outings, ranks, ready, city, cityError, navigate, openPlace } = useApp();
  const { stamps: places, visits } = album;
  const [choosing, setChoosing] = useState(false), [left, setLeft] = useState(false), [pointed, setPointed] = useState(null);
  const [kind, setKind] = useState(""), [asking, setAsking] = useState(false);
  // Only when location was already allowed on the map; the list never asks.
  const { here } = useHere(), [from, setFrom] = useState(null);
  const [target, clearTarget] = useHashTarget("list");
  useEffect(() => { setLeft(false); setKind(""); setAsking(false); setFrom(null); setPointed(null); }, [album.id]);
  // "#list/<place id>" opens that place's page.
  useEffect(() => {
    if (!target || !places.length) return;
    const place = places.find((p) => p.id === target);
    clearTarget();
    if (place) openPlace(place);
  }, [target, places]);

  const middle = useMemo(() => {
    const mid = (key) => places.map((p) => p[key]).sort((a, b) => a - b)[places.length >> 1];
    return places.length ? { lat: mid("lat"), lng: mid("lng") } : null;
  }, [places]);
  // The part you are in comes first. Set once, before you start reading, so
  // the lines never move under your finger as you walk.
  useEffect(() => { if (here && middle && !from && scrollY < 40 && distanceM(here, middle) < 40000) setFrom(here); }, [here, middle, from]);
  const parts = useMemo(() => (places.length ? districts(places, from || middle) : []), [places, from, middle]);
  const spotOf = useMemo(() => {
    const { spot } = standings(ranks, outings), byId = new Map(outings.map((o) => [o.id, o]));
    return (place) => spot(byId.get(visits.get(place.id)?.outingId));
  }, [ranks, outings, visits]);
  const isDone = (place) => states.get(place.id) === "done";
  // Nothing is counted before the journal is read, or if it can't be.
  const done = visits.size, toGo = places.length - done, onlyLeft = left && toGo > 0;
  // One kind at a time, with how many of what shows now it would leave.
  const showing = (place) => (!kind || place.set === kind) && !(onlyLeft && isDone(place)), counted = onlyLeft ? places.filter((p) => !isDone(p)) : places;
  const kinds = [{ value: "", label: "Anything", count: counted.length }, ...SETS.filter((set) => places.some((p) => p.set === set.id)).map((set) => ({ value: set.id, label: set.name, count: counted.filter((p) => p.set === set.id).length }))];
  const parted = parts.map((part) => ({ ...part, shown: part.places.filter(showing) })).filter((part) => part.shown.length);

  return (
    <div className="map-page">
      <h1 className="sr-only">{`Places in ${album.name}`}</h1>
      <ListMap places={places} states={states} center={album.center || city.center} pointed={pointed}>
        <Word side="left" over className="list-city" aria-haspopup="dialog" aria-label={`${album.name}${ready && places.length ? `, ${done} of ${places.length}` : ""}. Change city`} onClick={() => setChoosing(true)}>
          {album.name}{ready && places.length > 0 && <b>{done} of {places.length}</b>}
        </Word>
      </ListMap>
      <Word side="right" over className="map-page-back" onClick={() => navigate("map")}>Map</Word>

      <div className="map-page-side">
        {album.status === "loading" && <p className="list-status" role="status">Getting the list for {album.name}.</p>}
        {album.status === "error" && <div className="list-status" role="alert"><p>{cityError || "This list didn't load."}</p><Word onClick={album.retry}>Try again</Word></div>}
        {album.status === "empty" && <div className="list-status"><p>The map has no places to go in {album.name} yet. Pick a bigger town nearby.</p><Word onClick={() => setChoosing(true)}>Change city</Word></div>}
        {album.standIn && <div className="list-status" role="alert"><p>The full list for {album.name} didn't load. This is a shorter one from the map.</p><Word onClick={album.retry}>Try again</Word></div>}
        {places.length > 0 && <>
          {toGo === 0 ? <p className="set list-finished">You have been to all {places.length}</p>
            : done > 0 && <SegmentedControl className="list-show" label="Show" value={onlyLeft ? "left" : "all"} onChange={(value) => setLeft(value === "left")}
              options={[{ value: "all", label: `All ${places.length}` }, { value: "left", label: `Left ${toGo}` }]} />}
          {kinds.length > 2 && <Choice label="Kind" options={kinds} value={kind} open={asking} onOpen={setAsking} onChange={(value) => { setKind(value); setAsking(false); }} />}
          {!parted.length && <p className="list-status">You have been to all of those.</p>}
          {parted.map((part, i) => (
            <section key={part.name || i} aria-label={part.name || undefined}>
              {part.name && <h2 className="t-caps">{part.lead || part.name}{(ready || part.lead) && <small>{[part.lead && "and nearby", ready && `${part.places.filter(isDone).length} of ${part.places.length}`].filter(Boolean).join(", ")}</small>}</h2>}
              <ul className="lines">
                {part.shown.map((place) => (
                  <li key={place.id}><PlaceLine place={place} state={states.get(place.id)} spot={spotOf(place)} onClick={() => openPlace(place)}
                    onPointerEnter={(e) => e.pointerType === "mouse" && setPointed(place.id)} onPointerLeave={() => setPointed(null)} onFocus={() => setPointed(place.id)} onBlur={() => setPointed(null)} /></li>
                ))}
              </ul>
            </section>
          ))}
          <p className="map-page-note">
            {album.source === "wikipedia" ? <>Picked from Wikipedia articles about {album.name}, by their volunteer writers, shortened, under {LICENCE}. It knows the sights better than the food, so add the places you eat under Saved.</>
              : album.status === "ready" ? <>Picked from the <a href={places[0].sourceUrl} target="_blank" rel="noreferrer">Wikivoyage guide to {album.name}</a> by its volunteer writers, shortened, under {LICENCE}. Places close and move, so check before a long trip.</>
              : album.standIn ? <>These are nearby places on the map. Check details before going.</>
              : <>Nobody has written a guide to {album.name} yet, so this is a shorter list made from nearby places on the map. Check details before going.</>}
          </p>
        </>}
        <MapCredit />
      </div>
      {choosing && <Suspense fallback={null}><CityPanel onClose={() => setChoosing(false)} /></Suspense>}
    </div>
  );
}
