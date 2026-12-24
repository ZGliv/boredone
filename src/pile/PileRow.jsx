import React from "react";
import { placeLine } from "../city/placeText";
import { awayText } from "../map/homeText.js";
import PlaceThumb from "../place/PlaceThumb";
import { Button, Row } from "../ui";
import { clockText, fromLine, kmFrom, saveTitle, savedText, sourceName } from "./pile";

// "Bar in Polish Hill · 1.2 km away", as every row and sheet here says it. How
// far another city is says nothing.
export function placeFacts(place, near, miles) {
  const km = kmFrom(near, place);
  return [placeLine(place), km === null || km >= 100 ? "" : `${awayText(km, miles)} away`].filter(Boolean).join(" · ");
}

// One save in the list. With a place it is the place: its photo or its kind's
// icon, its name, its date if it has one (in rust until it is past), and where
// it came from. Without one it is your own words, with "Find it" beside them.
export default function PileRow({ save, place, near, miles, today, now, canEdit, onOpen, onFind }) {
  const clock = clockText(save, today), from = fromLine(save, now), when = clock && <span className="pile-clock">{clock}</span>;
  if (save.place) {
    const facts = placeFacts(place, near, miles);
    return (
      <li className="pile-row">
        <Row lead={<PlaceThumb place={place} />} title={save.place.name} onClick={onOpen} detail={<>{when}{facts && <span>{facts}</span>}<span>{from}</span></>} />
      </li>
    );
  }
  const words = save.source?.text?.trim(), Words = words ? "q" : "span";
  return (
    <li className="pile-row">
      <div className="row">
        <PlaceThumb />
        <div className="pile-loose">
          <button type="button" className="pile-words row-main" onClick={onOpen}>
            <Words className="row-title">{words ? saveTitle(save) : sourceName(save)}</Words>
            <span className="row-detail">{when}<span>{words ? from : savedText(save, now)}</span></span>
          </button>
          {canEdit && <Button kind="plain" onClick={onFind}>Find it</Button>}
        </div>
      </div>
    </li>
  );
}
