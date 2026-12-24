import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sheetDragAction } from "../sheetGesture.js";
import IconButton from "./IconButton.jsx";
import useSlide, { hold } from "./slide.js";
import useBackStep from "./useBackStep.js";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
// Open sheets, oldest first. Escape and Tab belong to the top one only, so a
// confirm over a sheet closes alone.
const open = [];

// A sheet from the foot of the screen, or on a wide one a card at its left.
// Goes away with its X, Escape, Back, a press outside it, or a swipe down.
// Focus is trapped and returns to the opener on close.
// Render it only while open: {place && <Sheet onClose={...}>}.
// children may be a function of close, for buttons that end the sheet.
// Mark the field to focus on open with data-autofocus (not autoFocus: React
// focuses that before the sheet can see who opened it).
// plain: no X, for a question whose answers are its ways out.
export default function Sheet({ title, label, onClose, canDismiss = true, plain = false, className = "", children }) {
  const sheet = useRef(null), drag = useRef(null);
  // Read during the first render, before any child takes focus.
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  const [offset, setOffset, letGo] = useSlide(sheet, { group: "sheet", low: true });
  const titleId = useId();
  const latest = useRef(onClose);
  latest.current = onClose;
  const close = () => { if (!canDismiss) return false; latest.current(); };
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
  useEffect(() => { if (!canDismiss) { drag.current = null; setOffset(0); } }, [canDismiss]);

  function down(event) {
    // A sheet down the side of a wide screen has nowhere to swipe to.
    if (!canDismiss || matchMedia("(min-width: 900px)").matches || event.button > 0 || event.target.closest("button,a,input,select,textarea")) return;
    drag.current = { x: event.clientX, y: event.clientY, t: performance.now(), from: hold(sheet.current) };
    setOffset(drag.current.from);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    if (!canDismiss || !drag.current) return;
    setOffset(Math.max(0, drag.current.from + event.clientY - drag.current.y));
  }
  function up(event) {
    if (!drag.current) return;
    const { x, y, t } = drag.current;
    drag.current = null;
    const down = event.clientY - y, elapsed = performance.now() - t;
    if (canDismiss && event.type === "pointerup" && sheetDragAction({ dx: event.clientX - x, dy: down, elapsed }) === "dismiss") letGo(down / Math.max(1, elapsed), close);
    else setOffset(0);
  }

  const style = offset ? { transform: `translateY(${offset}px)`, transition: "none" } : undefined;
  return createPortal(
    <div className="sheet-layer">
      <div className="sheet-scrim" onClick={close} />
      <section ref={sheet} className={`sheet ${className}`} role="dialog" aria-modal="true"
        aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : label} tabIndex={-1} style={style}>
        {canDismiss && <div className="panel-grab is-mark" aria-hidden="true" />}
        <header className="sheet-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {title && <h2 id={titleId} className="sheet-title">{title}</h2>}
        </header>
        <div className="sheet-body">{typeof children === "function" ? children(close) : children}</div>
        {!plain && <IconButton icon="close" label="Close" className="sheet-close" onClick={close} />}
      </section>
    </div>,
    document.body,
  );
}
