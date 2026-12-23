import React from "react";
import PlacePhoto from "../place/PlacePhoto";
import PlaceThumb from "../place/PlaceThumb";
import { Button, Row, Sheet } from "../ui";
import { placeFacts } from "./PileRow";
import { reasonText } from "./pile";

// "Is this the place?" One candidate at a time, best first: its photo when it
// has one, its kind's icon when not, its name and where it is.
export default function ConfirmSheet({ from, entry, index, total, near, miles, onYes, onNext, onKeep, onClose, busy }) {
  const { place, reason } = entry, facts = placeFacts(place, near, miles), why = reasonText(reason, total);
  return (
    <Sheet title="Is this the place?" onClose={onClose}>
      <p className="note">{from}</p>
      <div className="pile-cand" aria-live="polite">
        <PlacePhoto key={place.id} photo={place.mapPhoto} name={place.name} width={380} />
        <Row lead={!place.mapPhoto && <PlaceThumb place={place} />} title={<span className="pile-cand-name">{place.name}</span>}
          detail={<>{facts && <span>{facts}</span>}{why && <span>{why}</span>}{total > 1 && <span>Place {index + 1} of {total}</span>}</>} />
      </div>
      <div className="actions">
        <Button onClick={onYes} disabled={busy}>Yes, this is it</Button>
        <Button kind="plain" onClick={onNext} disabled={busy}>{index === total - 1 ? "No, find it" : "No, next"}</Button>
        <Button kind="text" className="pile-keep" onClick={onKeep}>Keep as a note</Button>
      </div>
    </Sheet>
  );
}
