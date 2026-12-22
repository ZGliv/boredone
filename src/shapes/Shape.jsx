import React from "react";
import { Icon, kindIcon } from "../ui";
import { markScale, pathOf } from "./draw.js";
import { area } from "./outline.js";
import useOutline from "./useOutline.js";
import "./shapes.css";

// A place as the map draws it: the outline of its own building or park, north
// up. Green when you have been, rust when saved or planned, building-tan
// until then. A place the map has no outline for is the map's round mark.
// solid: no courtyards, with a pale edge outside, for small ones on a map.
// Decorative: the row beside it carries the name and state in words.
export const toneOf = (state) => (state === "done" ? "done" : state === "saved" || state === "planned" ? "saved" : "none");
export default function Shape({ place, state, size = 38, solid = false, className = "" }) {
  const rings = useOutline(place), tone = toneOf(state);
  if (!rings) return (
    <span className={`shape shape-${tone} shape-round ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      {rings === null && <span><Icon name={kindIcon(place?.category)} size={Math.round(size * 0.46)} /></span>}
    </span>
  );
  const { scale, ox, oy } = markScale(rings, size - 3), drawn = solid ? rings.filter((ring) => area(ring) > 0) : rings, d = pathOf(drawn.length ? drawn : rings.slice(0, 1), scale, ox + 1.5, oy + 1.5);
  return (
    <svg className={`shape shape-${tone}${solid ? " is-solid" : ""} ${className}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <path className="shape-edge" d={d} /><path className="shape-fill" d={d} />
    </svg>
  );
}
