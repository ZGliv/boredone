// PilePage — owner: builder B (with src/pile/).
//
// Contract: takes no props; reads everything from useApp() (src/app/AppContext.js):
//   saves (newest first), outings, places, placeById, city, cityStatus,
//   actions.put / actions.remove / actions.visit, canEdit, toast, navigate.
// Saves are outings with status "saved" (src/saves.js). The add flow and the
// save sheets live in src/pile/usePileFlow.jsx, shared with the Map.
import React, { useEffect, useMemo } from "react";
import { useApp } from "../app/AppContext";
import useHashTarget from "../app/useHashTarget";
import { placeForOuting } from "../city/cityPlaces";
import { count } from "../city/placeText";
import { Button, Icon } from "../ui";
import PileRow from "../pile/PileRow";
import usePileFlow from "../pile/usePileFlow";
import useHere from "../tonight/useHere";
import { groupPile, tonightDate } from "../pile/pile";
import "@fontsource-variable/instrument-sans/wght-italic.css";
import "./PilePage.css";

export default function PilePage() {
  const { saves, places, placeById, canEdit, ready, navigate } = useApp();
  // Only when location was already allowed (on the Map); the Pile never asks.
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
  const placedCount = saves.filter((s) => s.place).length;

  const rows = (list, showClock) => list.map((save) => (
    <PileRow key={save.id} save={save} place={placeOf(save)} near={position} today={today} now={now} showClock={showClock} canEdit={canEdit}
      onOpen={(s) => sheets.open({ type: "save", id: s.id })} onFind={(s) => sheets.open({ type: "save", id: s.id, finding: true })} />
  ));
  const section = (label, list, showClock = false, className = "") => list.length > 0 && (
    <section className={`pile-group ${className}`} aria-label={label}>
      <h2 className="pile-sec"><span>{label}</span><span className="t-tab">{count(list.length)}</span></h2>
      <ul className="pile-list">{rows(list, showClock)}</ul>
    </section>
  );

  return (
    <>
      <header className="page-head pile-head">
        <div>
          <Button variant="text" icon="back" className="settings-back" onClick={() => navigate("passport")}>Passport</Button>
          <h1 className="page-title">Saved</h1>
          {saves.length > 0 && (
            <p className="pile-sum t-tab"><b>{count(saves.length)}</b> saved<span aria-hidden="true"> · </span><b>{count(placedCount)}</b> placed</p>
          )}
        </div>
        <button type="button" className="pile-add-btn" disabled={!canEdit} onClick={() => sheets.open({ type: "add" })} aria-label="Save a place">
          <Icon name="add" size={24} />
        </button>
      </header>

      {saves.length === 0 && <p className="empty-line">Nothing saved</p>}
      {section("Ending soon", groups.soon, true, "pile-group-soon")}
      {section("Not placed yet", groups.unplaced)}
      {section(groups.byDistance ? "Closest first" : "Newest first", groups.placed)}
      {section("Past", groups.past, true, "pile-group-past")}

      {sheets.element}
    </>
  );
}
