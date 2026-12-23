import React, { useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../app/AppContext";
import Panel from "../app/Panel";
import { directions } from "../app/routes";
import { placeLine } from "../city/placeText";
import PlaceBar from "../place/PlaceBar";
import PlacePhoto from "../place/PlacePhoto";
import useScreen from "../place/useScreen";
import { Button, Icon } from "../ui";
import useBackStep from "../ui/useBackStep.js";
import PhotoViewer from "./PhotoViewer";
import { longDay, visitFacts } from "./boardView";
import "../place/place.css";
import "./done.css";

// One visit, over the Journal and laid out like a place's page: your photos,
// when it was and how, what you wrote, and what you can do with it. Without a
// photo of yours it has the place's own.
export default function MemoryDetail({ memory, place, canEdit, actions, onBack }) {
  const { navigate } = useApp(), [viewing, setViewing] = useState(null), [lost, setLost] = useState(false);
  useBackStep(onBack);
  const screen = useScreen(onBack, { modal: false });
  const { name } = memory.place, where = placeLine(place), facts = visitFacts(memory), [first, ...others] = memory.photos;
  const photo = (src, i) => <button key={i} type="button" className="memory-photo" aria-label={`Open photo ${i + 1}`} onClick={() => setViewing(i)}><img src={src} loading={i ? "lazy" : undefined} alt={`Photo ${i + 1} from ${name}`} /></button>;
  return createPortal(
    <Panel ref={screen} className={`place memory${first || (place.mapPhoto && !lost) ? "" : " is-plain"}`} label={name} onClose={onBack} foot={
      <div className="actions">
        <Button disabled={!canEdit} onClick={() => actions.edit(memory)}>Edit</Button>
        <Button kind="plain" href={directions(memory.place)}>Directions</Button>
      </div>}>
      <PlaceBar back="Journal" onBack={onBack} onClose={() => navigate("map")} />
      {first ? photo(first, 0) : <PlacePhoto className="place-photo" photo={place.mapPhoto} name={name} width={420} onNone={() => setLost(true)} />}
      <div className="place-text">
        <span className="eyebrow">{longDay(memory.visitDate)}</span>
        <h1>{name}</h1>
        {facts && <p className="memory-facts">{facts[0].toUpperCase() + facts.slice(1)}</p>}
        {where && <p className="memory-where">{where}</p>}
        {memory.notes && <p className="memory-notes">{memory.notes}</p>}
      </div>
      {others.length > 0 && <div className="memory-photos">{others.map((src, i) => photo(src, i + 1))}</div>}
      <div className="place-more">
        <button type="button" disabled={!canEdit} onClick={() => actions.addPlan(memory.place)}><span>Plan it again</span><Icon name="plus" size={18} /></button>
        <button type="button" disabled={!canEdit} onClick={async () => { if (await actions.remove(memory)) onBack(); }}><span>Delete</span><Icon name="close" size={18} /></button>
      </div>
      {viewing != null && <PhotoViewer photos={memory.photos} index={viewing} name={name} onIndex={setViewing} onClose={() => setViewing(null)} />}
    </Panel>,
    document.querySelector(".shell"),
  );
}
