import React, { memo } from "react";
import { stampSvg } from "./art.js";
import "./stamp.css";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// One stamp. Blank (pale, numbered) until you have been; then your own photo
// fills it, or the drawing in full colour when you took none, under a
// postmark with the date you went.
//   place: an album place; photo: data URL; date: "2026-11-12" once done
function Stamp({ place, photo = "", date = "", saved = false, size = "md", className = "" }) {
  const done = !!date, [year, month, day] = (date || "").split("-");
  return (
    <span className={`stamp stamp-${size}${done ? " is-done" : ""}${saved ? " is-saved" : ""} ${className}`}>
      <span className="stamp-face">
        <span className="stamp-art">
          {photo ? <img src={photo} alt="" loading="lazy" decoding="async" /> : <span className="stamp-scene" dangerouslySetInnerHTML={{ __html: stampSvg(place.category) }} />}
          <span className="stamp-no t-num">{place.number}</span>
          {done && (
            <svg className="stamp-mark" viewBox="0 0 60 60" aria-hidden="true">
              <circle cx="30" cy="30" r="27" /><circle cx="30" cy="30" r="21" />
              <text x="30" y="29">{MONTHS[Number(month) - 1]} {Number(day)}</text><text x="30" y="41">{year}</text>
            </svg>
          )}
        </span>
        <span className="stamp-name">{place.name}</span>
      </span>
    </span>
  );
}
export default memo(Stamp);
