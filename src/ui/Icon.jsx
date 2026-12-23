import React from "react";
import { ICONS } from "./icons.js";

// Always decorative: the words beside it, or the button's label, say it.
export default function Icon({ name, size = 24, fill = false }) {
  const d = ICONS[name];
  if (!d) throw new Error(`No icon named "${name}".`);
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}
