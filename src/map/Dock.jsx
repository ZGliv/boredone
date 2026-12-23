import React, { useCallback, useRef } from "react";
import { directions } from "../app/routes";
import { kindLabel } from "../city/placeText";
import { shortDay } from "../done/boardView";
import { tonightDate } from "../pile/pile";
import PlacePhoto from "../place/PlacePhoto";
import PlaceThumb from "../place/PlaceThumb";
import usePlace from "../place/usePlace";
import { sheetDragAction } from "../sheetGesture.js";
import { Button, Icon, IconButton } from "../ui";

// The card at the foot of the map. It tells the map how much it covers.
function Dock({ onHeight, className = "", children, ...rest }) {
  const watch = useRef(null);
  const root = useCallback((el) => {
    watch.current?.disconnect();
    if (!el) return;
    watch.current = new ResizeObserver(() => onHeight(el.offsetHeight));
    watch.current.observe(el);
  }, [onHeight]);
  return <section ref={root} className={`dock ${className}`} {...rest}>{children}</section>;
}

// The pin you pressed. A swipe up opens its page, a swipe down lets it go.
export function PlaceDock({ place, away, canEdit, onHeight, onOpen, onClose }) {
  const mine = usePlace(place), { visit, plan, been, state } = mine, start = useRef(null);
  const said = visit ? been : plan ? (plan.planDate === tonightDate() ? "On tonight's plan" : plan.planDate ? `Planned for ${shortDay(plan.planDate)}` : "Planned") : state ? "Saved" : "";
  const photo = mine.photo || place.mapPhoto;
  return (
    <Dock onHeight={onHeight} className="dock-place" aria-label={place.name}
      onPointerDown={(e) => { start.current = e.target.closest("a, button") ? null : { x: e.clientX, y: e.clientY, t: performance.now() }; }}
      onPointerUp={(e) => {
        if (!start.current || e.pointerType === "mouse") return;
        const { x, y, t } = start.current, action = sheetDragAction({ dx: e.clientX - x, dy: e.clientY - y, elapsed: performance.now() - t });
        start.current = null;
        if (action === "expand") onOpen(); if (action === "dismiss") onClose();
      }}>
      <span className="dock-handle" aria-hidden="true" />
      <IconButton icon="close" label="Close" className="dock-close" onClick={onClose} />
      {photo && <PlacePhoto key={place.id} className="dock-photo" own={mine.photo} photo={place.mapPhoto} name={place.name} width={360} />}
      <div className="dock-head">
        {!photo && <PlaceThumb place={place} size={48} />}
        <div>
          <h2>{place.name}</h2>
          <p>{[kindLabel(place.category), away && `${away} away`].filter(Boolean).join(" · ")}{said && <span className={`state${visit ? "" : " is-saved"}`}>{said}</span>}</p>
        </div>
        {!visit && !plan && <IconButton icon="bookmark" label={mine.save ? "Saved, press to remove" : "Save"} aria-pressed={!!mine.save} className="save-btn" disabled={!canEdit} onClick={mine.toggle} />}
      </div>
      {place.line && <p className="dock-line">{place.line}</p>}
      <div className="actions">
        {visit ? <Button onClick={onOpen}>Details</Button> : <Button disabled={!canEdit} onClick={mine.went}>I went</Button>}
        <Button kind="plain" href={directions(place)}>Directions</Button>
        {!visit && <Button kind="plain" onClick={onOpen}>Details</Button>}
      </div>
    </Dock>
  );
}

// Nothing pressed: the next place to go, or what there is to say instead.
//   place, eyebrow, title, detail; run: what pressing it does; onAnother
export function NextDock({ place, eyebrow, title, detail, run, onAnother, onHeight }) {
  return (
    <Dock onHeight={onHeight} className="dock-next" aria-label={eyebrow || title}>
      <button type="button" className="dock-go" disabled={!run} onClick={run} aria-live="polite">
        {place && <PlaceThumb key={place.id} place={place} />}
        <span className="row-main">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <span className="row-title">{title}</span>
          {detail && <span className="row-detail">{detail}</span>}
        </span>
        {run && !onAnother && <Icon name="forward" size={20} />}
      </button>
      {onAnother && <IconButton icon="shuffle" label="Another place to go next" onClick={onAnother} />}
    </Dock>
  );
}
