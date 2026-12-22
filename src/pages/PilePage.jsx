// Saved: everything kept for later. Takes no props; reads useApp()
// (src/app/AppContext.js). Saves are outings with status "saved"
// (src/saves.js). One with a place opens that place's page; adding, and
// finding the place for one without, live in src/pile/usePileFlow.jsx, shared
// with the Map.
import React, { useEffect, useMemo } from "react";
import { useApp } from "../app/AppContext";
import useHashTarget from "../app/useHashTarget";
import { placeForOuting } from "../city/cityPlaces";
import SidePage, { PlacesMap } from "../album/SidePage";
import { usesMiles } from "../map/homeText.js";
import { Button } from "../ui";
import PileRow from "../pile/PileRow";
import usePileFlow from "../pile/usePileFlow";
import useHere from "../tonight/useHere";
import { groupPile, tonightDate } from "../pile/pile";
import "./PilePage.css";

export default function PilePage() {
  const { saves, places, placeById, canEdit, ready, city, album, openPlace } = useApp();
  // Only when location was already allowed (on the Map); this page never asks.
  const { here: position } = useHere();
  const sheets = usePileFlow(position);
  const [target, clearTarget] = useHashTarget("pile");
  // "#pile/<save id>" (from Tonight's "Find the place") opens that save's search.
  useEffect(() => {
    if (!target || !ready) return;
    if (saves.some((s) => s.id === target)) sheets.open({ type: "save", id: target, finding: true });
    clearTarget();
  }, [target, ready]);
  // The session day: until 5 am a save for "tonight" is still tonight.
  const now = new Date(), today = tonightDate(now);

  const placeOf = (save) => (save.place ? placeForOuting(save, places, placeById) || save.place : null);
  const groups = useMemo(() => groupPile(saves, { today, near: position, placeOf }), [saves, today, position, places]);
  const spots = useMemo(() => saves.map(placeOf).filter(Boolean), [saves, places]), miles = usesMiles(city, album.index);
  const part = (name, list, className = "") => list.length > 0 && (
    <section className={`part ${className}`} aria-label={name}>
      <h2 className="t-caps">{name}</h2>
      <ul className="pile-list">
        {list.map((save) => (
          <PileRow key={save.id} save={save} place={placeOf(save)} near={position} miles={miles} today={today} now={now} canEdit={canEdit}
            onOpen={() => (save.place ? openPlace(placeOf(save)) : sheets.open({ type: "save", id: save.id }))} onFind={() => sheets.open({ type: "save", id: save.id, finding: true })} />
        ))}
      </ul>
    </section>
  );

  return (
    <SidePage title="Saved" empty={ready && !saves.length} map={<PlacesMap places={spots} state="saved" />}>
      <Button disabled={!canEdit} onClick={() => sheets.open({ type: "add" })}>Save a place</Button>
      {ready && saves.length === 0 && <p className="empty-line">Save a place from the map, or paste a link or a name here.</p>}
      {part("Soon", groups.soon)}
      {part(groups.byDistance ? "Nearest first" : "Newest first", groups.placed)}
      {part("No place yet", groups.unplaced)}
      {part("Past", groups.past, "pile-past")}
      {sheets.element}
    </SidePage>
  );
}
