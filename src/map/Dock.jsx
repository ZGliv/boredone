import React, { useCallback, useRef } from "react";
import { sheetDragAction } from "../sheetGesture.js";
import PlaceThumb from "../place/PlaceThumb";
import { Icon, IconButton } from "../ui";

// The card at the foot of the map. It tells the map how much it covers.
function Dock({ onHeight, className = "", children, ...rest }) {
  const watch = useRef(null);
  const root = useCallback((el) => {
    watch.current?.disconnect();
    if (!el) return;
    watch.current = new ResizeObserver(() => onHeight(el.offsetHeight));
    watch.current.observe(el);
  }, [onHeight]);
  return <section ref={root} className={`dock ${className}`} {...rest}>{children}</section>;
}

// Nothing pressed: the next place to go, or what there is to say instead. A
// swipe up on a place opens it, as a press does.
//   place, eyebrow, title, detail; run: what pressing it does; onAnother
export function NextDock({ place, eyebrow, title, detail, run, onAnother, onHeight }) {
  const touch = useRef(null);
  const swipe = place && run && {
    style: { touchAction: "none" },
    onTouchStart: ({ touches: [one, two] }) => { touch.current = two ? null : { x: one.clientX, y: one.clientY }; },
    onTouchMove: ({ touches: [one] }) => {
      if (!touch.current || sheetDragAction({ dx: one.clientX - touch.current.x, dy: one.clientY - touch.current.y }) !== "expand") return;
      touch.current = null; run();
    },
  };
  return (
    <Dock onHeight={onHeight} className="dock-next" aria-label={eyebrow || title} {...swipe}>
      <button type="button" className="dock-go" disabled={!run} onClick={run} aria-live="polite">
        {place && <PlaceThumb key={place.id} place={place} />}
        <span className="row-main">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <span className="row-title">{title}</span>
          {detail && <span className="row-detail">{detail}</span>}
        </span>
        {run && !onAnother && <Icon name="forward" size={20} />}
      </button>
      {onAnother && <IconButton icon="shuffle" label="Another place to go next" onClick={onAnother} />}
    </Dock>
  );
}
