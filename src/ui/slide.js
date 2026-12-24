import { useLayoutEffect, useRef, useState } from "react";
import { leaveTime } from "../sheetGesture.js";

// How every sheet moves. It is always solid: it slides, and only what is on it
// fades. React takes a closed one away at once, with its focus, its keys and
// its step for Back; what slides off is its old element, put back as a picture
// nobody can press or hear. One opening meanwhile goes on from where that
// picture stands. On a wide screen the card stays put and only what is on it
// fades in; with reduced motion nothing moves.
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)", GO = "cubic-bezier(0.32, 0.5, 0.5, 1)";
// The sheets that are open, and the pictures of those on their way out.
//   group: "page", over the map; "form", over everything; "sheet" (ui/Sheet)
//   over: it came in over a page, which is still under it
const up = [], going = new Set();
// How much of a page shows as it starts: the map's card, which it grows from.
const DOCK = 88;

// The browser may have drawn a swipe back from the screen's edge itself, and a
// sheet does not leave twice. One too old to say has, if nothing was pressed.
let drawn = false, pressed = -Infinity, timer = 0;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (event) => {
    drawn = event.hasUAVisualTransition ?? performance.now() - pressed > 1000;
    clearTimeout(timer); timer = setTimeout(() => { drawn = false; }, 400);
  }, true);
  for (const kind of ["click", "keydown", "touchend"]) window.addEventListener(kind, () => { pressed = performance.now(); drawn = false; }, true);
}
// The page the app opens on is there from the start.
let started = false;
export const start = () => { started = true; };
const still = () => drawn || matchMedia("(prefers-reduced-motion: reduce)").matches;
const wide = () => matchMedia("(min-width: 900px)").matches;

// What moves goes on doing so on the screen while a page is being built, but in
// here its clock stands until the next frame: brought up to date before asking.
function catchUp(el) {
  const late = performance.now() - document.timeline.currentTime;
  if (late > 0) for (const motion of el.getAnimations()) if (motion.playState === "running" && !motion.pending) motion.currentTime += late;
}
const place = (el) => { catchUp(el); const { m41, m42 } = new DOMMatrix(getComputedStyle(el).transform); return [m41, m42]; };
const at = (x, y) => ({ transform: `translate(${x}px, ${y}px)` });
const shadeOf = (el) => (el.previousElementSibling?.matches(".panel-scrim, .sheet-scrim") ? el.previousElementSibling : null);
export const fade = (el) => { if (!still()) for (const part of el.querySelectorAll(":scope > :not(.panel-grab)")) part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: "ease-out" }); };

function remove(ghost) {
  going.delete(ghost);
  clearTimeout(ghost.timer);
  if (ghost.motion) { ghost.root.remove(); ghost.shade?.remove(); }
}
// Those on their way out make room; where the highest of them stood.
export function takeOver(group = "page") {
  const boxes = [...going].filter((ghost) => ghost.group === group).map((ghost) => { catchUp(ghost.el); const box = ghost.motion ? ghost.el.getBoundingClientRect() : ghost.box; remove(ghost); return box; });
  return boxes.sort((a, b) => a.top - b.top)[0] || null;
}

//   time: how long it takes to come in
//   low: only as tall as what is on it, so it can not come down from higher up
function enter(el, group, time, low) {
  const over = group === "page" && up.some((other) => other.group === group), shade = shadeOf(el);
  up.push({ el, group, over });
  if (!started || still()) { takeOver(group); return; }
  if (wide()) { if (!takeOver(group)) shade?.animate([{ opacity: 0 }, { opacity: 1 }], 120); fade(el); return; }
  // Where it will rest, without its own spring getting in the way.
  el.style.transition = "none";
  const rest = el.getBoundingClientRect(), [x, y] = place(el), leaving = [...going].filter((ghost) => ghost.group === group);
  const higher = low && leaving.some((ghost) => (ghost.motion ? ghost.el.getBoundingClientRect() : ghost.box).top < rest.top);
  // Shorter than the one leaving: it stands there already as that one goes down.
  const was = higher ? null : takeOver(group);
  if (higher) for (const ghost of leaving) { ghost.shade?.remove(); ghost.shade = null; }
  if (!higher) {
    const from = was ? at(x + was.left - rest.left, y + was.top - rest.top) : over ? at(x + innerWidth - rest.left, y) : at(x, y + innerHeight - rest.top - (group === "page" ? DOCK : 0));
    el.animate([from, at(x, y)], { duration: over && !was ? 260 : time, easing: EASE });
  }
  el.style.transition = "";
  if (was) fade(el);
  else if (!leaving.length) shade?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE });
}

// Called while it still stands; it moves once React has taken it away.
function leave(el, speed) {
  const [{ group, over }] = up.splice(up.findIndex((one) => one.el === el), 1);
  if (still()) return;
  const root = el.closest(".sheet-layer") || el, [x, y] = place(el);
  const ghost = { el, group, over, speed, root, above: up.filter((other) => other.group === group && el.compareDocumentPosition(other.el) & Node.DOCUMENT_POSITION_FOLLOWING), home: root.parentNode, shade: shadeOf(el), x, y, box: el.getBoundingClientRect(),
    // Taken out of the page and put back, whatever scrolls would be at its start.
    scrolled: [...el.querySelectorAll(".panel-scroll, .tn-body, .sheet-body, .near, .chips")].map((part) => [part, part.scrollTop, part.scrollLeft]) };
  going.add(ghost);
  queueMicrotask(() => slideOff(ghost));
}
function slideOff(ghost) {
  const { el, group, over: cameOver, speed, root, shade, x, y, box } = ghost;
  if (!going.has(ghost)) return;
  // One that stood over it and stays (a place, lowered to the map) goes on
  // covering it; all of it, and there is nothing to see leave.
  const above = ghost.above.find((other) => up.includes(other)), cover = above?.el.getBoundingClientRect();
  if (cover && cover.top <= box.top + 1 && cover.left <= box.left + 1 && cover.right >= box.right - 1) { going.delete(ghost); return; }
  const under = group === "page" && !above && up.findLast((other) => other.group === group), home = ghost.home?.isConnected ? ghost.home : document.querySelector(".shell");
  if (wide() || !home || root.isConnected) { going.delete(ghost); if (under && wide()) fade(under.el); return; }
  // Off the page it came in over, the way it came; but down by a finger, or
  // after a form that is going down too.
  const aside = cameOver && under && !speed && ![...going].some((other) => other.motion && !other.aside);
  for (const part of [el, root]) for (const name of ["role", "aria-modal", "aria-label", "aria-labelledby"]) part.removeAttribute(name);
  root.setAttribute("inert", ""); root.setAttribute("aria-hidden", "true"); root.classList.add("is-leaving");
  const over = above && (above.el.closest(".sheet-layer") || above.el), before = over?.parentNode === home ? shadeOf(over) || over : null;
  if (shade && root === el) home.insertBefore(shade, before);
  home.insertBefore(root, before);
  for (const [part, top, left] of ghost.scrolled) { part.scrollTop = top; part.scrollLeft = left; }
  const way = aside ? innerWidth - box.left : innerHeight + 40 - box.top, time = aside ? 260 : leaveTime(way, speed);
  ghost.aside = aside;
  ghost.motion = el.animate([at(x, y), aside ? at(x + way, y) : at(x, y + way)], { duration: time, easing: aside ? EASE : GO, fill: "forwards" });
  shade?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: time, fill: "forwards" });
  ghost.motion.onfinish = () => remove(ghost);
  ghost.timer = setTimeout(() => remove(ghost), 400);
}

// Taken hold of: it stops where it is; how far below its place that is.
export function hold(el) {
  catchUp(el);
  const top = el.getBoundingClientRect().top;
  for (const motion of el.getAnimations()) motion.cancel();
  return top - el.getBoundingClientRect().top;
}

// Lowered, or pulled up, while it still comes in: on from where it is.
export function goOn(el) {
  const coming = el.getAnimations().filter((motion) => !(motion instanceof CSSTransition));
  if (!coming.length) return;
  const from = place(el);
  for (const motion of coming) motion.cancel();
  el.style.transition = "none";
  const to = place(el);
  el.animate([at(...from), at(...to)], { duration: 220, easing: EASE });
  el.style.transition = "";
}

// For the element that is the sheet, for as long as it is there.
//   returns [dy, setDy, letGo]: how far a finger has it down; letGo(speed,
//   close) goes on from there, or comes back up if it does not close after all
//   (a question first)
export default function useSlide(ref, { group = "page", time = 300, low = false } = {}) {
  const [dy, setDy] = useState(0), speed = useRef(0), timer = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    enter(el, group, time, low);
    return () => { clearTimeout(timer.current); leave(el, speed.current); };
  }, []);
  const letGo = (fast, close) => {
    speed.current = fast;
    clearTimeout(timer.current); timer.current = setTimeout(() => { speed.current = 0; setDy(0); }, 300);
    close?.();
  };
  return [dy, setDy, letGo];
}
