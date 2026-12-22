// What the foot of the map says about a place: how far, and why it
// is the next one. Pure.
import { distance } from "../recommendations.js";
import { albumRowFor } from "../album/album.js";
import { kindLabel } from "../city/placeText.js";

// Distances read the way the road signs there do: miles in these countries.
const MILES = new Set(["US", "GB", "LR", "MM"]);
export const usesMiles = (city, index) => MILES.has(albumRowFor(city, index)?.[3] || (city?.detail || "").split(", ").at(-1));

// Reads on into "from Primanti Brothers" or "away": "half a mile", "300 feet",
// "2.5 miles", "550 m", "1.2 km".
export function awayText(km, miles = false) {
  if (!Number.isFinite(km)) return "";
  if (!miles) return km < 1 ? `${Math.max(50, Math.round(km * 20) * 50)} m` : `${km < 10 ? Number(km.toFixed(1)) : Math.round(km)} km`;
  const mi = km / 1.609344;
  if (mi < 0.19) return `${Math.max(1, Math.round((mi * 5280) / 100)) * 100} feet`;
  if (mi < 0.38) return "a quarter mile";
  if (mi < 0.63) return "half a mile";
  if (mi < 0.88) return "three quarters of a mile";
  if (mi < 1.25) return "a mile";
  return `${mi < 10 ? Number(mi.toFixed(1)) : Math.round(mi)} miles`;
}

// Cut at a word, so a description never ends mid-name.
export function shorten(text, max = 64) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1), at = cut.lastIndexOf(" ");
  return `${cut.slice(0, at > 0 ? at : max).replace(/[\s,;:.–-]+$/, "")}…`;
}

// The letters in a name's longest word, so the name can be set small enough to
// keep it whole. Scripts written without spaces may break anywhere.
export const longestWord = (name) => Math.max(1, ...name.split(/[\s–-]+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u).map((word) => word.length));

// Why this one is next. row: one of nextStamps(). That you planned it comes
// before anything, then a place you know nearby, then how far you are, then its
// own reason, then what it is.
const NEARBY_KM = 1.61;
export function nextWhy({ stamp, why, km, planned }, { stamps, visits, miles }) {
  if (planned) return "Next: you planned this one";
  let near = null;
  for (const other of stamps) {
    if (other.id === stamp.id || !visits.has(other.id)) continue;
    const away = distance(other, stamp);
    if (away <= NEARBY_KM && (!near || away < near.away)) near = { other, away };
  }
  const text = near ? `${awayText(near.away, miles)} from ${near.other.name}`
    : km != null ? `${awayText(km, miles)} from you`
    : why ? why[0].toLowerCase() + why.slice(1) : shorten(stamp.line || "") || kindLabel(stamp.category).toLowerCase();
  return text && `Next: ${text}`;
}
