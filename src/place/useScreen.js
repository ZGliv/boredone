import { useEffect, useLayoutEffect, useRef, useState } from "react";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled])';
const open = [];

// A full screen over the page: focus moves into it and stays, Escape leaves,
// and focus goes back to what opened it. Give the ref to an element with
// tabIndex={-1}. A sheet over it, or a later screen, has the keys first.
export default function useScreen(onLeave) {
  const screen = useRef(null), leave = useRef(onLeave);
  leave.current = onLeave;
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  useLayoutEffect(() => { screen.current.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const self = screen.current;
    open.push(self);
    const key = (event) => {
      if (open.at(-1) !== self || document.querySelector(".sheet")) return;
      if (event.key === "Escape") leave.current();
      if (event.key !== "Tab") return;
      const items = [...self.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length), first = items[0], last = items.at(-1), at = document.activeElement;
      if (!first) return;
      if (event.shiftKey ? at === first || !self.contains(at) || at === self : at === last || !self.contains(at)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      open.splice(open.indexOf(self), 1);
      // After the page underneath can take focus again.
      // What opened it may be gone (a visit saved from a page now closed): then
      // the page's own first thing.
      setTimeout(() => {
        for (const next of [opener, ...document.querySelectorAll(".place, .home-band-go, .page-title, .list-city")]) {
          if (document.activeElement && document.activeElement !== document.body) return;
          if (next?.isConnected) next.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return screen;
}
