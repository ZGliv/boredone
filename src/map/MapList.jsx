import React, { useRef, useState } from "react";
import { count, placeLine } from "../city/placeText";
import { sheetDragAction } from "../sheetGesture.js";
import { PlaceThumb, Row } from "../ui";

// The sheet under the map. Closed it is one line: the count. Swipe or tap it
// up for the places in the map's view, nearest the centre first; tap one to
// open it on the map. Swipe or tap down to close.
//   line: the count line; open/setOpen; view: placesInView() or null while
//   closed; states: id -> state; onPick(place)
export default function MapList({ line, open, setOpen, view, states, onPick }) {
  const drag = useRef(null);
  const [offset, setOffset] = useState(0);
  function down(event) {
    if (event.button > 0) return;
    drag.current = { x: event.clientX, y: event.clientY, t: performance.now() };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    if (drag.current) setOffset(event.clientY - drag.current.y);
  }
  function up(event) {
    if (!drag.current) return;
    const { x, y, t } = drag.current;
    drag.current = null;
    setOffset(0);
    const dx = event.clientX - x, dy = event.clientY - y;
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) { setOpen(!open); return; }
    const action = sheetDragAction({ dx, dy, elapsed: performance.now() - t, expanded: open });
    if (action === "expand") setOpen(true);
    else if (action === "collapse" || action === "dismiss") setOpen(false);
  }
  // Follow the finger a little, never past the top.
  const style = offset ? { transform: `translateY(${open ? Math.max(0, offset) : Math.max(-60, Math.min(0, offset))}px)`, transition: "none" } : undefined;
  return (
    <section className={`map-list${open ? " map-list-open" : ""}`} style={style} aria-label="Places">
      <header className="map-list-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span className="map-list-handle" aria-hidden="true" />
        <button type="button" className="map-list-grip" aria-expanded={open} aria-controls="map-list-rows"
          onClick={(event) => { if (event.detail === 0) setOpen(!open); }}>
          <span className="map-count t-tab" role="status">{line}</span>
        </button>
      </header>
      {open && view && (
        <div className="map-list-body" id="map-list-rows">
          <p className="map-list-sub t-tab">{view.total ? `${count(view.total)} in view` : "None in view"}</p>
          <ul className="map-list-rows">
            {view.rows.map((place) => (
              <li key={place.id}>
                <Row lead={<PlaceThumb place={place} state={states.get(place.id)} size={44} />} title={place.name} detail={placeLine(place)} onClick={() => onPick(place)} />
              </li>
            ))}
          </ul>
          {view.total > view.rows.length && <p className="map-list-sub map-list-more t-tab">Zoom in for all {count(view.total)}</p>}
        </div>
      )}
    </section>
  );
}
