import React from "react";
import { ICONS } from "./icons.js";

// <Icon name="tree"/>: a mark for the map's round badge (Shape's fallback).
// Always decorative; words beside it say what the place is.
export default function Icon({ name, size = 24 }) {
  const d = ICONS[name];
  if (!d) throw new Error(`No icon named "${name}".`);
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}
