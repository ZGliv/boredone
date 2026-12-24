import React, { memo } from "react";
import { kindLabel } from "../city/placeText";
import PlaceThumb from "./PlaceThumb";

// One place in a list, the same in every city: its photo when it has one, its
// kind's icon when not, then its name, its kind and one line.
//   spot: {rank, among} where it stands, when you have been (standings())
//   away: how far, in words, when that is known
//   small: a shorter row, for the long lists; note: a word more about it;
//   why: its line all the same, being what a search found
export default memo(function PlaceCard({ place, state, spot, away, small, note, why, onOpen }) {
  const said = state === "done" ? (spot ? `Been · #${spot.rank}` : "Been") : state === "planned" ? "Planned" : state === "saved" ? "Saved" : "";
  return (
    <button type="button" className="spot" onClick={() => onOpen(place)}>
      <PlaceThumb place={place} state={small ? state : ""} size={small ? 60 : 84} />
      <span className="spot-main">
        <span className="spot-name">{place.name}</span>
        <span className="spot-facts">{[kindLabel(place.category), note, away].filter(Boolean).join(" · ")}{said && <> · <span className={`state${state === "done" ? "" : " is-saved"}`}>{said}</span></>}</span>
        {(!small || why) && place.line && <span className="spot-line">{place.line}</span>}
      </span>
    </button>
  );
});
