import React from "react";
import { kindLabel } from "../city/placeText";
import PlaceThumb from "../place/PlaceThumb";
import { Row } from "../ui";

// One place on one row: its photo or kind, its name, and one fact under it.
//   number: its place in a ranking
//   spot: {rank, among} where it stands, when you have been (standings())
//   own: your photo of it
export default function PlaceLine({ place, state, number, spot, fact, own, ...rest }) {
  const said = state === "done" ? (spot ? `Been · #${spot.rank}` : "Been") : state === "planned" ? "Planned" : state === "saved" ? "Saved" : kindLabel(place.category);
  return <Row title={place.name} detail={fact ?? said} lead={<>{number && <span className="row-number">{number}</span>}<PlaceThumb place={place} state={state} own={own} size={48} /></>} {...rest} />;
}
