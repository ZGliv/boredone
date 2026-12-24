import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { sheetDragAction } from "../sheetGesture.js";
import useSlide, { fade, goOn, hold, takeOver } from "../ui/slide.js";
import useWide from "../ui/useWide.js";

// How far down each page was, for Back to return to. Opened afresh, a page
// starts at its top.
const scrolls = new Map();
export const forgetScroll = (page) => { for (const key of scrolls.keys()) if (key.startsWith(`${page}:`)) scrolls.delete(key); };

// The one frame every page stands in: over the map, a sheet up to the row of
// controls on a phone, a card down the left side on a wide screen. A swipe
// down on its handle, or on the page once at its top, closes it. It stays as
// one page takes another's place (page): only what is on it changes.
//   keep: the name its scroll position is kept under
//   modal: a form, over everything, with the rest shaded
//   peek: a phone's sheet standing low, showing its .panel-peek part only. A
//     press or a swipe up calls onExpand, a swipe down onClose; onPeekHeight
//     hears how tall that part is
//   onLower: what a swipe down does instead of onClose
export default forwardRef(function Panel({ label, className = "", modal = false, peek = false, onClose, onExpand, onLower, onPeekHeight, foot, page, keep, children, ...rest }, ref) {
  const start = useRef(null), scroller = useRef(null), section = useRef(null), wide = useWide();
  const root = useCallback((el) => { section.current = el; if (typeof ref === "function") ref(el); else if (ref) ref.current = el; }, [ref]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!keep) return;
    el.scrollTop = scrolls.get(keep) || 0;
    // Noted as it scrolls: by the time the page goes, there is no asking it.
    let top = el.scrollTop;
    const note = () => { top = el.scrollTop; };
    el.addEventListener("scroll", note, { passive: true });
    return () => { el.removeEventListener("scroll", note); scrolls.set(keep, top); };
  }, [keep]);
  useLayoutEffect(() => {
    const part = section.current.querySelector(".panel-peek");
    if (!peek || !part) return;
    scroller.current.scrollTop = 0;
    const measure = () => { const height = Math.min(part.offsetTop + part.offsetHeight, section.current?.offsetHeight || Infinity); section.current?.style.setProperty("--peek", `${height}px`); onPeekHeight?.(height); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(part);
    return () => watch.disconnect();
  }, [peek]);
  // Once it is where it rests: how low it stands is measured above.
  const [pulled, setDy, letGo] = useSlide(section, { group: modal ? "form" : "page", time: peek ? 220 : 300 });
  const was = useRef(page), stood = useRef(peek);
  useLayoutEffect(() => {
    if (was.current === page) return;
    was.current = page;
    takeOver(); fade(section.current);
    // The new page is told, and gets the focus the old one had (App.jsx).
    if (document.activeElement === section.current) section.current.blur();
  }, [page]);
  // Lowered, or pulled up, it goes there from under the finger.
  useLayoutEffect(() => { if (stood.current !== peek) { stood.current = peek; setDy(0); goOn(section.current); } }, [peek]);
  const dy = stood.current === peek ? pulled : 0;

  const settle = (dx, down, elapsed) => {
    const action = sheetDragAction({ dx, dy: down, elapsed });
    if (action === "dismiss") { letGo(down / Math.max(1, elapsed), peek ? onClose : onLower || onClose); return; }
    setDy(0);
    if (action === "expand" && peek) onExpand?.();
  };
  const end = (event) => {
    if (!start.current) return;
    const { x, y, t } = start.current;
    start.current = null;
    const dx = event.clientX - x, down = event.clientY - y;
    if (event.type !== "pointerup") setDy(0);
    else if (peek && Math.abs(dx) < 6 && Math.abs(down) < 6) { setDy(0); onExpand?.(); }
    else settle(dx, down, performance.now() - t);
  };
  // A finger on the page itself. Once it has gone further than a tap wavers it
  // is decided: the sheet's, or the page's own scrolling. (A form closes by its
  // handle and its X only, and a card on a wide screen by its X.)
  const latest = useRef(settle);
  latest.current = settle;
  useEffect(() => {
    const el = section.current;
    if (modal || wide || !onClose) return;
    let touch = null;
    const down = (event) => { if (touch?.ours) setDy(0); touch = event.touches.length === 1 && !event.target.closest(".panel-grab, input, textarea") ? { x: event.touches[0].clientX, y: event.touches[0].clientY, t: performance.now(), ours: null, bar: !!event.target.closest(".place-bar") } : null; };
    const move = (event) => {
      if (!touch) return;
      const dx = event.touches[0].clientX - touch.x, moved = event.touches[0].clientY - touch.y;
      if (touch.ours == null && Math.max(Math.abs(dx), Math.abs(moved)) < 8) return;
      touch.ours ??= Math.abs(moved) > Math.abs(dx) && (peek || (moved > 0 && (touch.bar || scroller.current.scrollTop <= 0)));
      if (!touch.ours) { touch = null; return; }
      if (event.cancelable) event.preventDefault();
      touch.dx = dx; touch.dy = moved;
      // At once when it is caught: a frame later it would show where it rests.
      if (touch.from == null) { touch.from = hold(el); flushSync(() => setDy(touch.from + moved)); }
      else setDy(touch.from + moved);
    };
    const up = () => { if (touch?.ours) latest.current(touch.dx, touch.dy, performance.now() - touch.t); touch = null; };
    const cancel = () => { if (touch?.ours) setDy(0); touch = null; };
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", cancel);
    return () => { el.removeEventListener("touchstart", down); el.removeEventListener("touchmove", move); el.removeEventListener("touchend", up); el.removeEventListener("touchcancel", cancel); };
  }, [modal, wide, peek, !onClose]);

  const dragged = dy && { transform: peek ? `translateY(max(0px, calc(100% - var(--peek) + ${dy}px)))` : `translateY(${Math.max(0, dy)}px)`, transition: "none" };
  return (
    <>
      {modal && <div className="panel-scrim" />}
      <section ref={root} className={`panel${modal ? " is-modal" : ""}${peek ? " is-peek" : ""} ${className}`} aria-label={label} tabIndex={-1} {...rest} style={dragged || undefined}
        onClick={peek ? (event) => { if (!event.target.closest("a, button, .panel-grab")) onExpand?.(); } : undefined}>
        {onClose && <div className="panel-grab" aria-hidden="true"
          onPointerDown={(e) => { if (e.button) return; start.current = { x: e.clientX, y: e.clientY, t: performance.now(), from: hold(section.current) }; setDy(start.current.from); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (start.current) setDy(start.current.from + (peek ? e.clientY - start.current.y : Math.max(0, e.clientY - start.current.y))); }}
          onPointerUp={end} onPointerCancel={end} />}
        <div key={page} ref={scroller} className="panel-scroll">{children}</div>
        {foot && <footer className="panel-foot">{foot}</footer>}
      </section>
    </>
  );
});
