// "Where have you been?": the open city's list to tick off in one pass, then,
// for the ones just ticked, how they were. Nothing is written until the end,
// and then all at once. App renders it over everything.
//   from: {lat, lng, folded} where the parts of town start, and the names of the
//   finished ones that stand after the others, as on the list; none from elsewhere
//   onSave(rows): [{place, rating}]; throws when they could not be kept
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import Panel from "../app/Panel";
import { finishedParts, inOrder } from "../album/districts.js";
import { kindLabel } from "../city/placeText";
import { VERDICTS } from "../done/boardView";
import PlaceThumb from "../place/PlaceThumb";
import useScreen from "../place/useScreen";
import { Button, Icon, IconButton, Row, SegmentedControl, useConfirm } from "../ui";
import useBackStep from "../ui/useBackStep.js";
import "./been.css";

const middle = (places) => { const mid = (key) => places.map((p) => p[key]).sort((a, b) => a - b)[places.length >> 1]; return { lat: mid("lat"), lng: mid("lng") }; };

export default function BeenPass({ from, onClose, onSave }) {
  const { album } = useApp(), confirm = useConfirm(), { stamps, visits } = album;
  const [ticks, setTicks] = useState({}), [rating, setRating] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // The list's own order. The one it opened with holds, so no row moves under your finger.
  const [start] = useState(() => from || middle(stamps)), [finished] = useState(() => from?.folded || finishedParts(album.parts));
  const parts = useMemo(() => inOrder(album.parts, start, finished), [album.parts, start, finished]);
  const ticked = parts.flatMap((part) => part.places).filter((p) => p.id in ticks && !visits.has(p.id));
  const total = visits.size + ticked.length, many = `${ticked.length} ${ticked.length === 1 ? "place" : "places"}`;

  async function leave() {
    if (busy || (ticked.length && !(await confirm(`Leave without adding ${many}?`, { action: "Leave", keep: "Stay" })))) return;
    onClose();
  }
  const step = (next) => { setError(""); setRating(next); };
  const back = () => { if (rating) step(false); else leave(); };
  const screen = useScreen(back);
  useBackStep(() => { if (busy || rating || ticked.length) { if (!busy) back(); return false; } onClose(); });
  // Each step keeps its own place on the page.
  const tops = useRef({}), shown = useRef(rating);
  useLayoutEffect(() => {
    if (shown.current === rating) return;
    shown.current = rating;
    const scroller = screen.current.querySelector(".panel-scroll");
    scroller.scrollTop = rating ? 0 : tops.current.list || 0;
    screen.current.focus({ preventScroll: true });
  }, [rating]);
  const toggle = (id) => setTicks(({ [id]: had, ...rest }) => (had === undefined ? { ...rest, [id]: 0 } : rest));
  async function save() {
    setBusy(true); setError("");
    try { await onSave(ticked.map((place) => ({ place, rating: ticks[place.id] }))); }
    catch (e) { setError(e.message); setBusy(false); }
  }

  const foot = <>
    {error && <p className="error-line" role="alert">{error}</p>}
    {rating
      ? <div className="actions"><Button disabled={busy} onClick={save}>{busy ? "Saving" : "Save"}</Button><Button kind="text" disabled={busy} onClick={save}>Skip</Button></div>
      : <Button className="wide" disabled={!ticked.length} onClick={() => { tops.current.list = screen.current.querySelector(".panel-scroll").scrollTop; step(true); }}>{ticked.length ? `Done, ${many}` : "Done"}</Button>}
  </>;
  return (
    <Panel ref={screen} modal className="been" role="dialog" aria-modal="true" label={rating ? "How were they?" : "Where have you been?"} onClose={leave} foot={foot}>
      <header className="page-head">
        {rating && <Button kind="text" className="page-back" disabled={busy} onClick={back}><Icon name="back" size={18} />Where you have been</Button>}
        <div className="page-name"><h1 className="page-title">{rating ? "How were they?" : "Where have you been?"}</h1></div>
        <IconButton icon="close" label="Close" className="page-close" disabled={busy} onClick={leave} />
        {!rating && <div className="been-count">
          <p role="status">{total} of {stamps.length}</p>
          <div className="progress" aria-hidden="true"><span style={{ width: `${(total / stamps.length) * 100}%` }} /></div>
        </div>}
      </header>
      {rating ? <ul className="rows been-verdicts">
        {ticked.map((place) => (
          <li key={place.id}>
            <Row lead={<PlaceThumb place={place} size={44} />} title={place.name} />
            <SegmentedControl label={`How was ${place.name}?`} options={VERDICTS} value={ticks[place.id]} onChange={(value) => setTicks((now) => ({ ...now, [place.id]: now[place.id] === value ? 0 : value }))} />
          </li>
        ))}
      </ul> : parts.map((part, i) => (
        <section key={part.name || i} aria-label={part.name || undefined}>
          {part.name && <h2 className="group-title">{part.name}</h2>}
          <ul className="rows">
            {part.places.map((place) => {
              const known = visits.has(place.id), on = known || place.id in ticks;
              return <li key={place.id}><Row className="been-row" lead={<PlaceThumb place={place} />} title={place.name} detail={kindLabel(place.category)} aria-pressed={on} disabled={known} onClick={() => toggle(place.id)}
                trail={<span className={`tick${on ? " is-on" : ""}`}>{on && <Icon name="check" size={16} />}</span>} /></li>;
            })}
          </ul>
        </section>
      ))}
    </Panel>
  );
}
