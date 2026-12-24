// Saved: everything kept for later. Takes no props; reads useApp()
// (src/app/AppContext.js). Saves are outings with status "saved"
// (src/saves.js). One with a place opens that place's page; adding, and
// finding the place for one without, live in src/pile/usePileFlow.jsx, shared
// with the Map.
import React, { useEffect, useMemo } from "react";
import { useApp } from "../app/AppContext";
import useHashTarget from "../app/useHashTarget";
import { placeForOuting } from "../city/cityPlaces";
import { usesMiles } from "../map/homeText.js";
import { Button, Icon, PageHead } from "../ui";
import PileRow from "../pile/PileRow";
import usePileFlow from "../pile/usePileFlow";
import useHere from "../tonight/useHere";
import { groupByCity, groupPile, tonightDate } from "../pile/pile";
import { townOf, useLooks } from "../place/looks.js";
import "./PilePage.css";

export default function PilePage() {
  const { saves, places, placeById, canEdit, ready, city, cities, album, openPlace } = useApp();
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

  // One in another city shows as it did there.
  const lookOf = useLooks(saves), here = (save) => placeForOuting(save, places, placeById);
  const placeOf = (save) => (save.place ? here(save) || lookOf(save) : null);
  const groups = useMemo(() => groupPile(saves, { today, near: position, placeOf }), [saves, today, position, places]);
  // By city once they are not all in the open one.
  const towns = useMemo(() => groupByCity(groups.placed, (save) => (here(save) ? { key: album.id, name: city.name || album.name } : townOf(save, { index: album.index, cities })), album.id), [groups, places, lookOf, album.id, album.index, cities, city.name]);
  const split = towns.length > 1 || (!!towns[0]?.key && towns[0].key !== album.id);
  const miles = usesMiles(city, album.index);
  const part = (name, list, className) => list.length > 0 && (
    <section key={name} className={className} aria-label={name}>
      <h2 className="group-title">{name}</h2>
      <ul className="rows">
        {list.map((save) => (
          <PileRow key={save.id} save={save} place={placeOf(save)} near={position} miles={miles} today={today} now={now} canEdit={canEdit}
            onOpen={() => (save.place ? openPlace(placeOf(save)) : sheets.open({ type: "save", id: save.id }))} onFind={() => sheets.open({ type: "save", id: save.id, finding: true })} />
        ))}
      </ul>
    </section>
  );

  const add = <Button className={ready && !saves.length ? "" : "wide"} disabled={!canEdit} onClick={() => sheets.open({ type: "add" })}><Icon name="plus" size={18} />Save a place</Button>;

  return (
    <>
      <PageHead title="Saved" />
      {ready && !saves.length
        ? <div className="empty"><p>Keep the places you want to go. Press Save on any place, or paste a link or a name here.</p>{add}</div>
        : add}
      {part("Soon", groups.soon)}
      {split ? towns.map((town) => part(town.name, town.saves)) : part(groups.byDistance ? "Nearest first" : "Newest first", groups.placed)}
      {part("No place yet", groups.unplaced)}
      {part("Past", groups.past, "pile-past")}
      {sheets.element}
    </>
  );
}
