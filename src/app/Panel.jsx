import React, { forwardRef, useLayoutEffect, useRef, useState } from "react";
import { sheetDragAction } from "../sheetGesture.js";

// How far down each page was, for Back to return to. Opened afresh, a page
// starts at its top.
const scrolls = new Map();
export const forgetScroll = (page) => { for (const key of scrolls.keys()) if (key.startsWith(`${page}:`)) scrolls.delete(key); };

// The one frame every page stands in: over the map, a sheet up to the row of
// controls on a phone, a card down the left side on a wide screen. A swipe
// down on its handle closes it.
//   keep: the name its scroll position is kept under
//   modal: a form, over everything, with the rest shaded
export default forwardRef(function Panel({ label, className = "", modal = false, onClose, foot, keep, children, ...rest }, ref) {
  const start = useRef(null), [dy, setDy] = useState(0), scroller = useRef(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!keep) return;
    el.scrollTop = scrolls.get(keep) || 0;
    return () => { scrolls.set(keep, el.scrollTop); };
  }, [keep]);
  const end = (event) => {
    if (!start.current) return;
    const { x, y, t } = start.current;
    start.current = null; setDy(0);
    if (event.type === "pointerup" && sheetDragAction({ dx: event.clientX - x, dy: event.clientY - y, elapsed: performance.now() - t }) === "dismiss") onClose?.();
  };
  return (
    <>
      {modal && <div className="panel-scrim" />}
      <section ref={ref} className={`panel${modal ? " is-modal" : ""} ${className}`} aria-label={label} tabIndex={-1} {...rest} style={dy ? { transform: `translateY(${dy}px)`, transition: "none" } : undefined}>
        {onClose && <div className="panel-grab" aria-hidden="true"
          onPointerDown={(e) => { if (e.button) return; start.current = { x: e.clientX, y: e.clientY, t: performance.now() }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (start.current) setDy(Math.max(0, e.clientY - start.current.y)); }}
          onPointerUp={end} onPointerCancel={end} />}
        <div ref={scroller} className="panel-scroll">{children}</div>
        {foot && <footer className="panel-foot">{foot}</footer>}
      </section>
    </>
  );
});
