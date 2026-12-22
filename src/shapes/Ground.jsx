import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { bounds, pathOf, pxPerMetre, widestSpot } from "./draw.js";
import { toneOf } from "./Shape.jsx";
import MapCrop from "./MapCrop.jsx";
import useOutline from "./useOutline.js";
import { Button } from "../ui";
import "./shapes.css";

// The ground shown around a spot the map has no outline for, in metres.
const AROUND = [[[-70, -70], [70, -70], [70, 70], [-70, 70]]];
const FLOOD_MS = 620, SLAB = 64, LEAST = 30, CORNER = { w: 132, h: 76 };

// The block of the map a place stands on, with its own building as the thing
// you press. Pressing floods it green from under the finger, then onPress runs.
//   state: "done" | "saved" | "planned" | ""; label: the word on the building
//   onPress: omit for a building that only shows its label
//   say: the button's whole meaning, when the label alone does not carry it
//   fill: how much of the block's height the outline may take
//   foot: how much of the block's foot its children (words) lie on
//   corner: a word stands in the top right corner
// Where the map has no outline, a plain dot marks the spot. There, and on a
// building too narrow for the word, the word stands on a slab under the map.
export default function Ground({ place, state = "", label, say, onPress, disabled = false, fill = 0.68, foot = 0, corner = false, className = "", children }) {
  const root = useRef(null), word = useRef(null), run = useRef(null), found = useOutline(place), rings = found || AROUND;
  const located = Number.isFinite(place.lat) && Number.isFinite(place.lng), lat = located ? place.lat : 0, lng = located ? place.lng : 0;
  run.current = onPress; // As it is when the flood ends, not when it began.
  // The outline is usually to hand. While it is not, wait a moment before the
  // dot stands in for it, so it does not flash by.
  const [late, setLate] = useState(false);
  useEffect(() => { setLate(false); const timer = setTimeout(() => setLate(true), 900); return () => clearTimeout(timer); }, [place.id]);
  const [box, setBox] = useState(null), [flood, setFlood] = useState(null), [size, setSize] = useState(44);
  const clip = useId().replace(/:/g, "");
  useLayoutEffect(() => {
    const measure = () => setBox({ w: root.current.clientWidth, h: root.current.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  const shape = useMemo(() => bounds(rings), [rings]);
  // The word's own width in its height, with a third of a letter clear around it.
  const wide = (label?.length || 0) * 0.46 + 0.5;
  const spot = useMemo(() => (label && found ? widestSpot(rings, wide / 1.3) : null), [rings, label]);
  const look = (slab) => {
    // As close as lets the whole outline stand in the block with room around it.
    const h = box.h - slab, open = h - foot, fit = Math.min((box.w * 0.74) / shape.w, (open * fill) / shape.h), across = Math.cos((lat * Math.PI) / 180);
    const zoom = Math.max(9, Math.min(20.6, Math.log2((fit * 40075016.686 * across) / 512)));
    const scale = pxPerMetre(zoom, lat), cx = shape.x + shape.w / 2, cy = shape.y + shape.h / 2;
    const center = { lng: lng + cx / (111319.49 * across), lat: lat - (cy + foot / 2 / scale) / 111319.49 };
    return { h, zoom, scale, center, ox: box.w / 2 - cx * scale, oy: open / 2 - cy * scale };
  };
  const ready = found !== undefined || late;
  const view = useMemo(() => {
    if (!box?.w || !box.h) return null;
    const whole = look(0), fits = !!found && (!label || (spot && (spot.w * whole.scale) / wide >= LEAST));
    return onPress && ready && !fits ? { ...look(SLAB), slab: true } : whole;
  }, [box, shape, spot, lat, lng, foot, fill, ready, !!onPress]);
  // The word as large as the building lets it be, never smaller than reads well.
  useLayoutEffect(() => {
    if (!view || !word.current) return;
    const at = word.current.scrollWidth / size;
    setSize(Math.max(LEAST, Math.min(140, box.w * 0.18, (view.h - foot) * 0.26, ((spot?.w || 0) * view.scale) / (at + 0.5))));
  }, [view, spot, label, found]);
  useEffect(() => {
    if (!flood) return;
    // Blank again once the press has done its work, for when you come back.
    const timer = setTimeout(() => { run.current?.(); setFlood(null); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : FLOOD_MS);
    return () => clearTimeout(timer);
  }, [flood]);

  const tone = toneOf(state);
  function press(event, inside = true) {
    if (flood) return;
    if (tone === "done" || !found) { onPress(); return; }
    const at = root.current.getBoundingClientRect(), under = inside && event.detail > 0;
    setFlood(under ? { x: event.clientX - at.left, y: event.clientY - at.top } : { x: view.ox + spotX, y: view.oy + spotY });
  }
  const d = view && found && pathOf(rings, view.scale, view.ox, view.oy);
  const spotX = view ? (spot ? spot.x : shape.x + shape.w / 2) * view.scale : 0, spotY = view ? (spot ? spot.y : shape.y + shape.h / 2) * view.scale : 0;
  const slab = onPress && (!located || view?.slab), Tag = onPress ? "button" : "div";
  const building = view && { left: view.ox + shape.x * view.scale, top: view.oy + shape.y * view.scale, width: shape.w * view.scale, height: shape.h * view.scale };
  const clear = view && [
    { x: 0, y: view.h - foot, w: foot ? box.w : 0, h: foot },
    corner && { x: box.w - CORNER.w, y: 0, ...CORNER },
    found ? { x: building.left, y: building.top, w: building.width, h: building.height } : { x: view.ox - 14, y: view.oy - 14, w: 28, h: 28 },
  ].filter(Boolean);
  return (
    <div ref={root} className={`ground ground-${tone}${flood ? " is-flooding" : ""}${located ? "" : " is-bare"} ${className}`}>
      {view && located && <div className="ground-map" style={{ height: view.h }}>
        <MapCrop center={view.center} zoom={view.zoom} clear={clear} />
        {ready && !found && <span className="ground-dot" style={{ left: view.ox, top: view.oy }} />}
        {d && <svg className="ground-ink" width={box.w} height={view.h} aria-hidden="true">
          <clipPath id={clip}><path d={d} /></clipPath>
          <path className="ground-edge" d={d} /><path className="ground-fill" d={d} />
          {flood && <g clipPath={`url(#${clip})`}><circle className="ground-flood" cx={flood.x} cy={flood.y} r={Math.hypot(box.w, box.h)} style={{ transformOrigin: `${flood.x}px ${flood.y}px` }} /></g>}
        </svg>}
        {/* With the slab the building still takes the press, but only the slab says so. */}
        {d && <Tag type={onPress ? "button" : undefined} className="ground-press" aria-label={onPress ? say : undefined} aria-hidden={slab ? true : undefined} tabIndex={slab ? -1 : undefined}
          disabled={onPress ? disabled : undefined} onClick={onPress ? press : undefined}
          style={{ ...building, width: Math.max(48, building.width), height: Math.max(48, building.height) }}>
          {label && !slab && <span ref={word} className="ground-word set" style={{ left: spotX - shape.x * view.scale, top: spotY - shape.y * view.scale, fontSize: size }}>{label}</span>}
        </Tag>}
        {children}
      </div>}
      {!located && children}
      {slab && <Button ink={tone !== "done"} className="ground-slab" aria-label={say} disabled={disabled} onClick={(event) => press(event, false)}>{label}</Button>}
    </div>
  );
}
