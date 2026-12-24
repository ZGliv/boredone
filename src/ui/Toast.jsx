import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const ToastContext = createContext(() => {});
// const toast = useToast(); toast("Saved", {action: {label: "Undo", run}}).
// toast(null) clears the current one. One with something to press stays longer.
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [shown, setShown] = useState(null), timer = useRef(0);
  const toast = useCallback((text, { action = null, ms = action ? 5000 : 2500 } = {}) => {
    clearTimeout(timer.current);
    if (text == null) { setShown(null); return; }
    const run = action && (() => { action.run(); setShown(null); });
    setShown({ text, action: action && { ...action, run }, id: Date.now() });
    timer.current = setTimeout(() => setShown(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Over an open sheet, the map's card or a page's buttons it stands on that one's top edge, so
  // it never covers its buttons, unless that would put it high on the screen.
  const slot = useRef(null);
  useEffect(() => {
    if (!shown) return;
    let frame = 0;
    const place = () => {
      const el = slot.current;
      if (el) {
        const under = [...document.querySelectorAll(".sheet, .dock, .panel-foot")].filter((x) => x.getClientRects().length && !x.closest("[inert]")).at(-1);
        el.style.transform = "";
        const own = el.getBoundingClientRect(), box = under?.getBoundingClientRect();
        const over = box && box.left < own.right && box.right > own.left ? own.bottom + 10 - box.top : 0;
        if (over > 0 && box.top > window.innerHeight * 0.4) el.style.transform = `translateY(${-over}px)`;
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [shown]);
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-slot" role="status" aria-live="polite">
        {shown && (
          <div ref={slot} className="toast" key={shown.id}>
            <span>{shown.text}</span>
            {shown.action && <button type="button" onClick={shown.action.run}>{shown.action.label}</button>}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
