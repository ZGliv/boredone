import React, { memo } from "react";
import { kindLabel } from "../city/placeText";
import PlacePhoto from "./PlacePhoto";
import PlaceThumb from "./PlaceThumb";

// One place in a list, the same in every city: its photo when it has one, its
// kind's icon when not, then its kind, name and one line.
//   spot: {rank, among} where it stands, when you have been (standings())
//   away: how far, in words, when that is known
export default memo(function PlaceCard({ place, state, spot, away, onOpen }) {
  const said = state === "done" ? (spot ? `Been · #${spot.rank}` : "Been") : state === "planned" ? "Planned" : state === "saved" ? "Saved" : "";
  return (
    <article className="card">
      <PlacePhoto photo={place.mapPhoto} name={place.name} width={330} />
      <div className="card-head">
        {!place.mapPhoto && <PlaceThumb place={place} />}
        <div>
          <div className="card-top"><span className="eyebrow">{[kindLabel(place.category), away].filter(Boolean).join(" · ")}</span>{said && <span className={`state${state === "done" ? "" : " is-saved"}`}>{said}</span>}</div>
          <h3><button type="button" onClick={() => onOpen(place)}>{place.name}</button></h3>
          {place.line && <p className="card-line">{place.line}</p>}
        </div>
      </div>
    </article>
  );
});
