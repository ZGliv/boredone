import React from "react";
import { placeLine } from "../city/placeText";
import { awayText } from "../map/homeText.js";
import Ground from "../shapes/Ground";
import { Button, Sheet, Word } from "../ui";
import { kmFrom, reasonText } from "./pile";

// "Is this the place?" One candidate at a time, best first: where it stands on
// the map, its building outlined in rust, and its name.
export default function ConfirmSheet({ from, entry, index, total, near, miles, onYes, onNext, onKeep, onClose, busy }) {
  const { place, reason } = entry;
  const km = kmFrom(near, place);
  const line = [placeLine(place), km === null ? "" : `${awayText(km, miles)} away`].filter(Boolean).join(", ");
  const why = reasonText(reason, total);
  const photo = place.photo?.url && place.photo?.license ? place.photo : null;
  return (
    <Sheet title="Is this the place?" onClose={onClose} className="pile-sheet">
      <p className="pile-from">{from}</p>
      <div className="pile-ground"><Ground key={place.id} place={place} state="saved" /></div>
      <div className={`pile-cand${photo ? " has-photo" : ""}`} aria-live="polite">
        {photo && <img src={photo.url} alt="" />}
        <div>
          <p className="pile-cand-name set">{place.name}</p>
          <p className="pile-facts">{line && <span>{line}</span>}{why && <span>{why}</span>}{total > 1 && <span>Place {index + 1} of {total}</span>}</p>
        </div>
      </div>
      {photo && <p className="pile-facts">Photo: {[photo.author, photo.license].filter(Boolean).join(", ")}</p>}
      <div className="words">
        <Word onClick={onNext} disabled={busy}>{index === total - 1 ? "No, find it" : "No, next"}</Word>
        <Word onClick={onKeep}>Keep as a note</Word>
      </div>
      <Button onClick={onYes} disabled={busy}>Yes, this is it</Button>
    </Sheet>
  );
}
