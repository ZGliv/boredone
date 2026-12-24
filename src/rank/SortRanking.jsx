// The rated places still waiting for a spot, one after another, by the same
// question the visit's form asks. Each one is kept as soon as it is settled.
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import Panel from "../app/Panel";
import { openingSpot, placeAt, RANK_GROUPS, rankGroup, rankRows, standings, tierOf, unplaced, without } from "../album/ranks.js";
import { placeForOuting } from "../city/cityPlaces";
import { lookOf } from "../place/looks.js";
import { verdictLabel } from "../done/boardView";
import useScreen from "../place/useScreen";
import { Button, IconButton, Row } from "../ui";
import useBackStep from "../ui/useBackStep.js";
import Compare from "./Compare";
import "./rank.css";

export default function SortRanking({ onRanks, onClose }) {
  const { ranks, outings, places, placeById, toast } = useApp();
  const screen = useScreen(onClose);
  useBackStep(onClose);
  const [later, setLater] = useState([]), [last, setLast] = useState("");
  // One you skipped is out of it until next time, also as the one to compare with.
  const among = useMemo(() => without(outings, later), [outings, later]), left = useMemo(() => unplaced(ranks, among), [ranks, among]);
  const visit = left[0], rows = useMemo(() => (visit ? rankRows(ranks, among, visit) : []), [ranks, among, visit]);
  const tier = visit && tierOf(visit.rating), rivals = rows.filter((r) => r.tier === tier).map((r) => r.outing);
  const group = visit && RANK_GROUPS.find((g) => g.id === rankGroup(visit.place)).name;
  const look = (o) => placeForOuting(o, places, placeById) || lookOf(o);
  const put = (at) => onRanks((now) => placeAt(now, outings, visit, at, among));
  // One typed without a town can be the same as two that differ, which leaves
  // nothing to hold it against. After the last one there is nothing left to ask.
  const asked = useRef(false);
  useLayoutEffect(() => {
    if (visit && !rivals.length) put(openingSpot(rows, visit.rating));
    else if (visit) asked.current = true;
    else { if (last) toast(last); onClose(); }
  }, [visit?.id, rivals.length]);
  // Settled or skipped, the next pair starts from the top of the page.
  useLayoutEffect(() => { if (asked.current && document.activeElement === document.body) screen.current?.focus({ preventScroll: true }); }, [visit?.id]);
  function placed(i) {
    const at = rows.findIndex((r) => r.tier === tier) + i;
    // The number it has on You, where one skipped here has none, nor any below it.
    const spot = standings(placeAt(ranks, outings, visit, at, among), outings).spot(visit);
    setLast(`${visit.place.name} ${spot ? `is #${spot.rank} in ${spot.among}` : "has its spot"}`);
    put(at);
  }
  return (
    <Panel ref={screen} modal className="sort" role="dialog" aria-modal="true" label="Put your places in order" onClose={onClose} foot={<Button kind="plain" className="wide" onClick={onClose}>Done</Button>}>
      <header className="page-head">
        <h1 className="page-title">Put them in order</h1>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      {visit && rivals.length > 0 && <>
        <p className="sort-why">{group}, {verdictLabel(tier).toLowerCase()} · {left.length} left</p>
        <Compare key={`${visit.id}:${rivals.map((o) => o.id)}`} place={look(visit)} own={visit.photos[0]} rivals={rivals} look={look} onPlaced={placed} onSkip={() => setLater((was) => [...was, visit])} />
        <p className="sort-last" role="status">{last}</p>
      </>}
    </Panel>
  );
}

// "4 places to put in order", where there are any: on You, and once on the list
// after a pass of ticks.
export function SortRow() {
  const { ranks, outings, canEdit, actions } = useApp(), n = useMemo(() => unplaced(ranks, outings).length, [ranks, outings]);
  if (!n) return null;
  return <Row className="sort-row" title={`${n} ${n === 1 ? "place" : "places"} to put in order`} trail={<Button kind="plain" disabled={!canEdit} onClick={actions.sortRanks}>Sort them</Button>} />;
}
