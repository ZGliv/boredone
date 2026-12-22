import { useEffect, useRef } from "react";

// Back, by button or by swipe, closes the top thing that is open over a page:
// a sheet, a question, Tonight, a photo, a visit, a form. Each gets a step of
// its own in the history. The list here says what is open, and settle() makes
// the history match it, so a step is never left behind for a Back to do nothing.
//   useBackStep(leave): leave() closes it, or returns false while it can't
//   leaveSteps(run): closes them all, gives their steps up, then run()
const layers = [], waiting = [];
let timer = 0, moving = false;
const steps = () => history.state?.layer || 0;

function settle() {
  clearTimeout(timer); timer = 0;
  if (moving) return;
  const have = steps(), want = waiting.length ? 0 : layers.length;
  if (have > want) { moving = true; history.go(want - have); return; }
  if (waiting.length) {
    for (const layer of layers.splice(0).reverse()) layer.leave();
    for (const run of waiting.splice(0)) run();
  }
  for (let step = have + 1; step <= layers.length; step++) history.pushState({ ...history.state, layer: step }, "");
}
// Going back takes a moment, and one thing often closes as another opens.
const soon = () => { clearTimeout(timer); timer = setTimeout(settle); };

function landed() {
  const ours = moving;
  moving = false;
  // Forward onto a step nothing stands on ends in settle(), which backs off it.
  while (!ours && layers.length > steps()) {
    const layer = layers.pop();
    if (layer.leave() === false) { layers.push(layer); break; }
  }
  settle();
}
if (typeof window !== "undefined") {
  window.addEventListener("popstate", landed);
  // Reloaded with something open: it is closed now, and its step goes too.
  soon();
}

export function leaveSteps(run) {
  waiting.push(run);
  settle();
}

// Says that something is open; returns how to say it is gone.
export function openStep(leave) {
  const layer = { leave };
  layers.push(layer);
  // At once, so the very next Back is for this; but one closing just now may
  // have a step to hand on.
  if (timer) soon(); else settle();
  return () => { const at = layers.indexOf(layer); if (at >= 0) layers.splice(at, 1); soon(); };
}

export default function useBackStep(leave) {
  const latest = useRef(leave);
  latest.current = leave;
  useEffect(() => openStep(() => latest.current()), []);
}
