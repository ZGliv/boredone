import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sheetDragAction } from "../sheetGesture.js";
import useBackStep from "./useBackStep.js";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
// Open sheets, oldest first. Escape and Tab belong to the top one only, so a
// confirm over a sheet closes alone.
const open = [];

// A slab over the foot of the screen. Goes away with its word "Close", Escape,
// Back, a press outside it, or a swipe down on its top edge.
// Focus is trapped and returns to the opener on close.
// Render it only while open: {place && <Sheet onClose={...}>}.
// children may be a function of close, for buttons that end the sheet.
// Mark the field to focus on open with data-autofocus (not autoFocus: React
// focuses that before the sheet can see who opened it).
// plain: no "Close", for a question whose answers are its ways out.
// at: a style for where it stands (Confirm).
export default function Sheet({ title, label, onClose, canDismiss = true, plain = false, at, className = "", children }) {
  const sheet = useRef(null), drag = useRef(null);
  // Read during the first render, before any child takes focus.
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  const [offset, setOffset] = useState(0), [leaving, setLeaving] = useState(false);
  const titleId = useId();
  const close = () => { if (!canDismiss) return false; setLeaving(true); };
  useBackStep(close);

  useLayoutEffect(() => {
    (sheet.current.querySelector("[data-autofocus]") || sheet.current).focus({ preventScroll: true });
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    const self = sheet.current;
    open.push(self);
    const key = (event) => {
      if (open.at(-1) !== self) return;
      if (event.key === "Escape") { event.stopPropagation(); close(); }
      if (event.key === "Tab") {
        const items = [...sheet.current.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (!items.includes(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
        else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      open.splice(open.indexOf(self), 1);
    };
  }, [canDismiss]);
  useEffect(() => {
    if (!leaving) return;
    const done = setTimeout(onClose, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
    return () => clearTimeout(done);
  }, [leaving]);

  useEffect(() => { if (!canDismiss) { drag.current = null; setOffset(0); } }, [canDismiss]);

  function down(event) {
    // A sheet down the side of a wide screen has nowhere to swipe to.
    if (!canDismiss || matchMedia("(min-width: 900px)").matches || event.button > 0 || event.target.closest("button,a,input,select,textarea")) return;
    drag.current = { x: event.clientX, y: event.clientY, t: performance.now() };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    if (!canDismiss || !drag.current) return;
    setOffset(Math.max(0, event.clientY - drag.current.y));
  }
  function up(event) {
    if (!drag.current) return;
    const { x, y, t } = drag.current;
    drag.current = null;
    const action = sheetDragAction({ dx: event.clientX - x, dy: event.clientY - y, elapsed: performance.now() - t });
    if (canDismiss && action === "dismiss") close();
    else setOffset(0);
  }

  const style = !leaving && offset ? { ...at, transform: `translateY(${offset}px)`, transition: "none" } : at;
  return createPortal(
    <div className={`sheet-layer${leaving ? " sheet-leaving" : ""}`}>
      <div className="sheet-scrim" onClick={close} />
      <section ref={sheet} className={`sheet ${className}`} role="dialog" aria-modal="true"
        aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : label} tabIndex={-1} style={style}>
        <header className="sheet-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {title && <h2 id={titleId} className="sheet-title">{title}</h2>}
        </header>
        <div className="sheet-body">{typeof children === "function" ? children(close) : children}</div>
        {!plain && <button type="button" className="sheet-close" onClick={close}><span>Close</span></button>}
      </section>
    </div>,
    document.body,
  );
}
