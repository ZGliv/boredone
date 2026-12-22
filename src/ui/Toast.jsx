import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Word from "./Word.jsx";

const ToastContext = createContext(() => {}), HostContext = createContext({ current: null, setHosts: () => {} });
// const toast = useToast(); toast("Saved", {action: {label: "Undo", run}}).
// toast(null) clears the current one. adds: it goes on from what a screen
// that shows it itself already says, instead of standing in for it.
export const useToast = () => useContext(ToastContext);

// For a screen with its own line for news (the map's band): while active, the
// band across the foot stays away and this returns {text, action, adds}.
export function useToastHere(active) {
  const { current, setHosts } = useContext(HostContext);
  useEffect(() => {
    if (!active) return;
    setHosts((n) => n + 1);
    return () => setHosts((n) => n - 1);
  }, [active]);
  return active ? current : null;
}

export function ToastProvider({ children }) {
  const [current, setCurrent] = useState(null), [hosts, setHosts] = useState(0);
  const timer = useRef(0);
  const toast = useCallback((text, { action = null, adds = false, ms = 3200 } = {}) => {
    clearTimeout(timer.current);
    if (text == null) { setCurrent(null); return; }
    const run = action && (() => { action.run(); setCurrent(null); });
    setCurrent({ text, adds, action: action && { ...action, run }, id: Date.now() });
    timer.current = setTimeout(() => setCurrent(null), action ? ms + 2000 : ms);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const host = useMemo(() => ({ current, setHosts }), [current]), shown = hosts ? null : current;
  // The band lies across the foot of the screen. Over an open sheet it stands
  // on the sheet's top edge so it never covers the sheet's buttons, unless the
  // sheet is taller than 60% of the screen: then it would cover the page's name.
  const slot = useRef(null);
  useEffect(() => {
    if (!shown) return;
    let frame = 0;
    const place = () => {
      const el = slot.current;
      if (el) {
        const sheet = [...document.querySelectorAll(".sheet")].at(-1);
        const top = sheet ? sheet.getBoundingClientRect().top : Infinity;
        el.style.transform = "";
        el.classList.remove("is-raised");
        const over = el.getBoundingClientRect().bottom - top;
        if (over > 0 && top > window.innerHeight * 0.4) { el.style.transform = `translateY(${-over}px)`; el.classList.add("is-raised"); }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [shown]);
  return (
    <ToastContext.Provider value={toast}>
      <HostContext.Provider value={host}>{children}</HostContext.Provider>
      <div ref={slot} className="toast-slot" role="status" aria-live="polite">
        {shown && (
          <div className="toast" key={shown.id}>
            <span>{shown.text}</span>
            {shown.action && <Word side="right" onClick={shown.action.run}>{shown.action.label}</Word>}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
