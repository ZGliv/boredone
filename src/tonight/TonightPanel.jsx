import React, { useEffect, useRef, useState } from "react";
import { directions } from "../app/routes";
import { sheetDragAction } from "../sheetGesture.js";
import { Button, Choice, Icon, IconButton } from "../ui";
import useSlide, { hold } from "../ui/slide.js";
import useBackStep from "../ui/useBackStep.js";
import { kindLabel } from "../city/placeText.js";
import { shortDay } from "../done/boardView";
import PlaceThumb from "../place/PlaceThumb";
import usePlace from "../place/usePlace";
import { awayText } from "../map/homeText.js";
import { COMPANY, ENERGY, OUTING_TYPES, pickDay, sessionDate } from "./tonightModel.js";
import "./tonight.css";

// Tonight's three, over the map: a sheet at its foot on a phone, a card down
// its left side on a wide screen. Press one and it opens where it stands, with
// what you can do about it. "Filter" puts three questions over them. The X,
// Back, or a swipe down on its top, for the map.
//   tonight: useTonight(); openId/setOpenId: the pick that is open
//   placeOf(pick): the place to draw for it, or null; planOf(pick): the plan standing for the pick's venue, or null
//   onGo(pick), onSave(pick), onRefuse(pick), onDone(plan), onHeight(px), onClose()
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekdayOf = (day) => WEEKDAY[new Date(`${day}T12:00:00`).getDay()];
const when = (d) => `${WEEKDAY[d.getDay()]}, ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "am" : "pm"}`;
const labelOf = (options, value) => options.find((option) => option.value === value)?.label;

// Been there already, or just back from it.
function Went({ place, disabled }) {
  const { visit, went } = usePlace(place);
  return visit ? null : <Button kind="plain" disabled={disabled} onClick={went}>I went</Button>;
}

export default function TonightPanel({ tonight, openId, setOpenId, placeOf, planOf, canEdit, states, pendingPick, miles, onSave, onGo, onRefuse, onDone, onHeight, onClose }) {
  const root = useRef(null), body = useRef(null), drag = useRef(null);
  const [offset, setOffset, letGo] = useSlide(root, { low: true }), [choosing, setChoosing] = useState(false);
  const { picks } = tonight, today = sessionDate(tonight.now), busy = !canEdit || !!pendingPick;
  useBackStep(onClose);
  // Focus is handed over, and back to the button that opened it.
  useEffect(() => {
    root.current.focus({ preventScroll: true });
    return () => { setTimeout(() => { if (document.activeElement === document.body) document.querySelector(".home-tonight")?.focus({ preventScroll: true }); }); };
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(() => onHeight?.(root.current?.offsetHeight || 0));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { root.current.querySelector(".is-open")?.scrollIntoView({ block: "nearest" }); }, [openId]);

  // Going or saving takes away the button that was pressed: on to the next one.
  useEffect(() => { if (!pendingPick && openId && document.activeElement === document.body) root.current.querySelector(".is-open .actions .btn")?.focus({ preventScroll: true }); }, [pendingPick]);

  function down(event) {
    // A card down the side of a wide screen has nowhere to swipe to.
    if (matchMedia("(min-width: 900px)").matches || event.button > 0 || event.target.closest("button")) return;
    drag.current = { x: event.clientX, y: event.clientY, t: performance.now(), from: hold(root.current) };
    setOffset(drag.current.from);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) { if (drag.current) setOffset(Math.max(0, drag.current.from + event.clientY - drag.current.y)); }
  function up(event) {
    if (!drag.current) return;
    const { x, y, t } = drag.current;
    drag.current = null;
    const down = event.clientY - y, elapsed = performance.now() - t;
    if (event.type === "pointerup" && sheetDragAction({ dx: event.clientX - x, dy: down, elapsed }) === "dismiss") letGo(down / Math.max(1, elapsed), onClose);
    else setOffset(0);
  }

  const { family, company, energy } = tonight;
  const types = tonight.types.some((type) => type.value === family) ? tonight.types : [...tonight.types, { ...OUTING_TYPES.find((type) => type.value === family), count: 0 }];
  const chosen = [company && labelOf(COMPANY, company), energy && labelOf(ENERGY, energy), family !== "all" && labelOf(types, family)].filter(Boolean).join(", ");

  return (
    <section ref={root} tabIndex={-1} className="tn" style={offset ? { transform: `translateY(${offset}px)`, transition: "none" } : undefined} aria-label="Tonight">
      <div className="panel-grab is-mark" aria-hidden="true" />
      <header className="tn-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <h2>Tonight</h2>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      <div ref={body} className="tn-body">
        <div className="tn-bar">
          <p>{when(tonight.now)}. Hours not checked.</p>
          <Button kind="text" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}><Icon name="filter" size={18} />{chosen || "Filter"}</Button>
        </div>
        {choosing && <div className="tn-ask">
          <Choice label="Who with" options={COMPANY} value={company} onChange={tonight.setCompany} />
          <Choice label="Energy" options={ENERGY} value={energy} onChange={tonight.setEnergy} />
          <Choice label="Kind of thing" options={types} value={family} onChange={tonight.setFamily} />
        </div>}
        {!picks.length && <div className="empty" role="status"><p>{tonight.pool ? "That is everything for tonight." : family !== "all" ? "Nothing of that kind left for tonight." : "Nothing left to suggest here tonight."}</p></div>}
        <ol className="tn-list">
          {picks.map((pick) => {
            const open = pick.id === openId, plan = planOf(pick);
            // The pick's day: tonight, or the later date a save is for.
            const day = pickDay(pick, tonight.now), later = day !== today, onDay = !!plan && plan.planDate === day;
            const planLine = plan && (onDay ? (later ? `Planned ${shortDay(day)}` : "On tonight's plan") : plan.planDate ? `Planned ${shortDay(plan.planDate)}` : "Planned");
            const state = pick.place ? states.get(pick.place.id) : null, doing = pendingPick?.id === pick.id ? pendingPick.action : "";
            const canSave = pick.kind === "place" && pick.place && !plan && state !== "done" && state !== "saved";
            const said = planLine || (state === "done" ? "Been" : state === "saved" || pick.save ? "Saved" : "");
            const spot = placeOf(pick), away = pick.km == null ? "" : `${awayText(pick.km, miles)} away`;
            const kind = pick.event ? "Event" : kindLabel(pick.place?.category);
            // Closed, one reason, else the place's own line. Open, all there is
            // to say, with how long ago you saved it last.
            const why = pick.reasons.map((r) => r.text), age = (text) => /^Saved /.test(text);
            const reasons = [...why.filter((text) => !age(text)), !pick.event && pick.place?.line, ...why.filter(age)].filter(Boolean);
            const lines = [...(open ? [(pick.event || away) && pick.line, ...reasons] : [reasons[0] || (away && pick.line)]), pick.beyond && !said && "Not on the list"];
            const way = pick.spot && directions({ ...pick.spot, name: pick.place?.name || pick.event?.venueName || pick.title, address: pick.place?.address || "" });
            return (
              <li key={pick.id} className={`card${open ? " is-open" : ""}`}>
                <button type="button" className="tn-pick" aria-expanded={open} onClick={() => setOpenId(open ? null : pick.id)}>
                  <PlaceThumb place={spot} state={state || (pick.save ? "saved" : "")} />
                  <span>
                    <span className="card-top"><span className="eyebrow">{[away || pick.event ? kind : pick.line, away].filter(Boolean).join(" · ")}</span>{said && <span className={`state${said === "Been" ? "" : " is-saved"}`}>{said}</span>}</span>
                    <span className="tn-name">{pick.title}</span>
                    {lines.filter(Boolean).map((line) => <span key={line} className="card-line">{line}</span>)}
                  </span>
                </button>
                {open && <div className="actions">
                  {/* Once it is the plan, the way there is what you need next. */}
                  {onDay
                    ? <>{way && <Button href={way}>Directions</Button>}{!later && <Button kind={way ? "plain" : "main"} disabled={busy} onClick={() => onDone(plan)}>I went</Button>}</>
                    : <Button disabled={busy} onClick={() => onGo(pick)}>{doing === "plan" ? "Planning" : later ? `Go ${weekdayOf(day)}` : "Go tonight"}</Button>}
                  {pick.place && !pick.event && !onDay && <Went place={pick.place} disabled={busy} />}
                  {canSave && <Button kind="plain" disabled={busy} onClick={() => onSave(pick)}>{doing === "save" ? "Saving" : "Save"}</Button>}
                  {way && !onDay && <Button kind="plain" href={way}>Directions</Button>}
                  {pick.event?.url ? <Button kind="plain" href={pick.event.url}>Event page</Button> : !pick.spot && pick.save?.source?.url && <Button kind="plain" href={pick.save.source.url}>Open link</Button>}
                  <Button kind="plain" disabled={!!pendingPick} onClick={() => { onRefuse(pick); root.current.focus({ preventScroll: true }); }}>Not tonight</Button>
                </div>}
              </li>
            );
          })}
        </ol>
        {tonight.pool > picks.length && <Button kind="plain" className="wide" onClick={() => { tonight.more(); setOpenId(null); body.current.scrollTop = 0; }}><Icon name="shuffle" size={18} />{tonight.left > 2 ? "Three others" : tonight.left ? "Others" : "Start again"}</Button>}
      </div>
    </section>
  );
}
