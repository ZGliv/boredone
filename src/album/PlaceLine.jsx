import React from "react";
import Shape from "../shapes/Shape";
import { Row } from "../ui";
import { kindLabel } from "../city/placeText";
import { ordinal } from "./ranks.js";
import "./placeLine.css";

// One place on one line: its outline, its name as the map would letter it, and
// one fact at the right, which drops under a name too long to share the line.
//   number: its place in a ranking
//   spot: {rank, among} where it stands, when you have been (standings())
export default function PlaceLine({ place, state, number, spot, fact, ...rest }) {
  const trail = fact ?? (state === "done" ? <span className="line-been"><b className="set"><span className="sr-only">Been. </span>{spot ? ordinal(spot.rank) : "Been"}</b>{spot && <small>{spot.among}</small>}</span>
    : state === "planned" ? <b className="line-saved">Planned</b> : state === "saved" ? <b className="line-saved">Saved</b> : kindLabel(place.category));
  return (
    <Row className={`line${number ? " line-numbered" : ""}`} title={place.name} trail={trail || null} {...rest}
      lead={<span className="line-lead">{number && <span className="set line-number">{number}</span>}<Shape place={place} state={state} size={40} /></span>} />
  );
}
