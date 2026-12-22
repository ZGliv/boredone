import React from "react";
import { useApp } from "../app/AppContext";
import { directions, targetHash } from "../app/routes";
import { distanceText, kindLabel } from "../city/placeText";
import { factDate, verdictLabel } from "../done/boardView";
import { distance } from "../recommendations.js";
import { makeSave } from "../saves";
import { saveForPlace, planFor } from "../tonight/tonightModel";
import { Button, Sheet } from "../ui";
import { atStamps } from "./album.js";
import Stamp from "./Stamp";

// One stamp up close: what it is, why it is on the list, and what to do next.
export default function StampSheet({ place, visit, score, here, onClose }) {
  const { album, states, saves, outings, places, placeById, actions, canEdit, toast, navigate } = useApp();
  const state = states.get(place.id) || "";
  // The save or plan behind this stamp, at any branch of it.
  const original = (hit) => (hit && outings.find((o) => o.id === hit.id)) || null;
  const save = state === "saved" ? original(saveForPlace(place, atStamps(album.stamps, saves), places, placeById)) : null;
  const plan = state === "planned" ? original(planFor({ place }, atStamps(album.stamps, outings), { places, placeById })) : null;
  const facts = [kindLabel(place.category), place.address, here && distanceText(distance(here, place))].filter(Boolean).join(" · ");
  async function saveIt() {
    try { await actions.put(makeSave({ place })); } catch (error) { toast(error.message); }
  }
  function swap(close) {
    const done = album.swap(place);
    if (!done) { toast("No spare stamps left for this city"); return; }
    close();
    toast(`${done.name} is on your list instead`, { action: { label: "Undo", run: done.undo } });
  }
  return (
    <Sheet label={place.name} onClose={onClose} className="stamp-sheet">
      {(close) => <>
        <Stamp size="lg" place={place} photo={visit?.photos[0]} date={visit?.visitDate} saved={!!state && !visit} />
        <p className="stamp-facts">{facts}</p>
        {place.line && <p className="stamp-why">{place.line}</p>}
        {place.source === "Wikipedia" && <p className="stamp-facts"><a href={place.sourceUrl} target="_blank" rel="noreferrer">Read about it on Wikipedia</a></p>}
        {visit ? <>
          <p className="stamp-visit">{[factDate(visit.visitDate), verdictLabel(visit.rating), score != null && `${score.toFixed(1)} on your list`].filter(Boolean).join(" · ")}</p>
          <div className="stamp-actions">
            <Button variant="primary" disabled={!canEdit} onClick={() => { close(); actions.edit(visit); }}>{visit.photos.length ? "Edit" : "Add your photo"}</Button>
            <Button variant="quiet" icon="directions" href={directions(place)} aria-label="Directions" />
          </div>
        </> : <>
          <div className="stamp-actions">
            <Button variant="primary" icon="check" disabled={!canEdit} onClick={() => { close(); if (plan || save) actions.visit(plan || save); else actions.saveVisit(place); }}>I went</Button>
            <Button variant="quiet" disabled={!canEdit || !!state} onClick={saveIt}>{state === "planned" ? "Planned" : state ? "Saved" : "Save"}</Button>
            <Button variant="quiet" icon="directions" href={directions(place)} aria-label="Directions" />
          </div>
          <div className="stamp-more">
            <Button variant="text" icon="map" onClick={() => navigate(targetHash("map", place.id))}>Show on map</Button>
            {album.status === "ready" && <Button variant="text" icon="swap" onClick={() => swap(close)}>Swap it out</Button>}
          </div>
        </>}
      </>}
    </Sheet>
  );
}
