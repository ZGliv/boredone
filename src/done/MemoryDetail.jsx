import React, { useEffect, useRef, useState } from "react";
import { directions } from "../app/routes";
import { placeLine, streetOf } from "../city/placeText";
import MapCredit from "../album/MapCredit";
import Ground from "../shapes/Ground";
import { Button, PageHead, Word } from "../ui";
import useBackStep from "../ui/useBackStep.js";
import PhotoViewer from "./PhotoViewer";
import { longDay, visitFacts } from "./boardView";
import "./done.css";

// One visit, a page of its own inside the Journal: when it was and what you
// wrote, its photos edge to edge, and where it is, in green on the map (down
// the left side on a wide screen).
export default function MemoryDetail({ memory, place, canEdit, actions, onBack }) {
  const [viewing, setViewing] = useState(null);
  useBackStep(onBack);
  const back = useRef(onBack);
  back.current = onBack;
  // Escape is for the photo, question or form over the visit first.
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape" && !document.querySelector(".sheet-layer, [role=dialog]")) back.current(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const { name } = memory.place, onMap = Number.isFinite(place.lat) && Number.isFinite(place.lng);
  const where = placeLine(place), way = <Word side="right" href={directions(memory.place)} sub={streetOf(place.address)}>Directions</Word>;
  return (
    <article className="map-page memory">
      <div className="map-page-map memory-place">
        {onMap ? <Ground place={place} state="done" foot={84}><div className="memory-way">{way}</div></Ground> : place.address && way}
      </div>
      <div className="map-page-side">
        <PageHead title={name} back={["journal", "Journal"]} onBack={onBack} />
        <div className="memory-words">
          <p className="memory-facts">{visitFacts(memory, longDay(memory.visitDate))}</p>
          {where && <p className="memory-where">{where}</p>}
          {memory.notes && <p className="memory-notes">{memory.notes}</p>}
        </div>
        {memory.photos.length > 0 && <div className="memory-photos">
          {memory.photos.map((src, i) => (
            <button key={i} type="button" aria-label={`Open photo ${i + 1}`} onClick={() => setViewing(i)}><img src={src} loading={i ? "lazy" : undefined} alt={`Photo ${i + 1} from ${name}`} /></button>
          ))}
        </div>}
        <div className="memory-do">
          <Button disabled={!canEdit} onClick={() => actions.edit(memory)}>Edit</Button>
          <div className="words">
            <Word disabled={!canEdit} onClick={() => actions.addPlan(memory.place)}>Plan it again</Word>
            <Word disabled={!canEdit} onClick={async () => { if (await actions.remove(memory)) onBack(); }}>Delete</Word>
          </div>
          <MapCredit />
        </div>
      </div>
      {viewing != null && <PhotoViewer photos={memory.photos} index={viewing} name={name} onIndex={setViewing} onClose={() => setViewing(null)} />}
    </article>
  );
}
