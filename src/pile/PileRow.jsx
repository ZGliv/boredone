import React from "react";
import { placeLine } from "../city/placeText";
import { awayText } from "../map/homeText.js";
import Shape from "../shapes/Shape";
import { Row, Word } from "../ui";
import { isExpired } from "../saves";
import { clockText, fromLine, kmFrom, saveTitle, savedText, sourceName } from "./pile";

// One save in the list. With a place it is the place: its outline in rust, its
// name, its date if it has one, and where it came from; tan once the date is
// past. Without one it is only your words, set as words, with "Find it" beside
// them.
export default function PileRow({ save, place, near, miles, today, now, canEdit, onOpen, onFind }) {
  const clock = clockText(save, today), from = fromLine(save, now), when = clock && <b className="pile-clock">{clock}</b>;
  if (save.place) {
    const km = kmFrom(near, place), line = [placeLine(place), km === null ? "" : `${awayText(km, miles)} away`].filter(Boolean).join(", ");
    return (
      <li className="pile-row">
        <Row lead={<Shape place={place} state={isExpired(save, today) ? "" : "saved"} size={56} />} title={save.place.name} onClick={onOpen}
          detail={<>{when}{line && <span>{line}</span>}<span>{from}</span></>} />
      </li>
    );
  }
  const words = save.source?.text?.trim();
  return (
    <li className="pile-row pile-loose">
      <button type="button" className="pile-words" onClick={onOpen}>
        {words ? <q>{saveTitle(save)}</q> : <cite>{sourceName(save)}</cite>}
        <span className="row-detail">{when}<span>{words ? from : savedText(save, now)}</span></span>
      </button>
      {canEdit && <Word side="right" onClick={onFind}>Find it</Word>}
    </li>
  );
}
