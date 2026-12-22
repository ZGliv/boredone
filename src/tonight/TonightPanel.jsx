import React, { useEffect, useRef, useState } from "react";
import { directions } from "../app/routes";
import { sheetDragAction } from "../sheetGesture.js";
import Shape from "../shapes/Shape";
import { Button, Choice, Word } from "../ui";
import useBackStep from "../ui/useBackStep.js";
import { shortDay } from "../done/boardView";
import { awayText } from "../map/homeText.js";
import { COMPANY, ENERGY, OUTING_TYPES, pickDay, sessionDate } from "./tonightModel.js";
import "./tonight.css";

// Tonight's three, where the foot of the map was: the band's one place become
// three. Press one and it opens where it stands, with what you can do about it.
// "Narrow it down" puts three questions in their place. Swipe the top down,
// "Close" or Back, for the map.
//   tonight: useTonight(); openId/setOpenId: the pick that is open
//   placeOf(pick): the place to draw for it, or null; planOf(pick): the plan standing for the pick's venue, or null
//   onGo(pick), onSave(pick), onDone(plan), onHeight(px), onClose()
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekdayOf = (day) => WEEKDAY[new Date(`${day}T12:00:00`).getDay()];
const when = (d) => `${WEEKDAY[d.getDay()]}, ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "am" : "pm"}`;

export default function TonightPanel({ tonight, openId, setOpenId, placeOf, planOf, canEdit, states, pendingPick, miles, onSave, onGo, onDone, onHeight, onClose }) {
  const root = useRef(null), drag = useRef(null);
  const [offset, setOffset] = useState(0), [choosing, setChoosing] = useState(false), [asked, setAsked] = useState("");
  const { picks } = tonight, today = sessionDate(tonight.now), busy = !canEdit || !!pendingPick;
  useBackStep(onClose);
  // The word that opened it is gone while it is open, so focus is handed over,
  // and back once the word is there again.
  useEffect(() => {
    root.current.focus({ preventScroll: true });
    return () => { setTimeout(() => { if (document.activeElement === document.body) document.querySelector(".home-top > .word-right")?.focus({ preventScroll: true }); }); };
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(() => onHeight?.(root.current?.offsetHeight || 0));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { root.current.querySelector(".is-open")?.scrollIntoView({ block: "nearest" }); }, [openId]);

  function down(event) {
    if (event.button > 0 || event.target.closest("button")) return;
    drag.current = { x: event.clientX, y: event.clientY, t: performance.now() };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) { if (drag.current) setOffset(Math.max(0, event.clientY - drag.current.y)); }
  function up(event) {
    if (!drag.current) return;
    const { x, y, t } = drag.current;
    drag.current = null; setOffset(0);
    if (sheetDragAction({ dx: event.clientX - x, dy: event.clientY - y, elapsed: performance.now() - t }) === "dismiss") onClose();
  }

  // One of the questions; answering it folds it up again.
  const question = (id, label, value, choose, options) => (
    <Choice label={label} value={value} options={options} open={asked === id} onOpen={(open) => setAsked(open ? id : "")} onChange={(next) => { choose(next); setAsked(""); }} />
  );

  return (
    <section ref={root} tabIndex={-1} className="tn" style={offset ? { transform: `translateY(${offset}px)` } : undefined} aria-label="Tonight">
      <header className="tn-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div><h2 className="set">Tonight</h2><p className="t-tab">{when(tonight.now)}</p></div>
        <Word side="right" onClick={onClose}>Close</Word>
      </header>
      {choosing ? <div className="tn-body tn-choose" id="tn-choose">
        {question("kind", "Kind", tonight.family, tonight.setFamily, [...tonight.types, ...(tonight.types.some((type) => type.value === tonight.family) ? [] : [{ ...OUTING_TYPES.find((type) => type.value === tonight.family), count: 0 }])])}
        {question("with", "With", tonight.company, tonight.setCompany, COMPANY)}
        {question("mood", "Mood", tonight.energy, tonight.setEnergy, ENERGY)}
      </div> : <div className="tn-body">
        {!picks.length && <p className="tn-none" role="status">{tonight.family !== "all" ? "Nothing of that kind left for tonight." : "Nothing left to suggest here tonight."}</p>}
        <ol className="tn-list">
          {picks.map((pick) => {
            const open = pick.id === openId, plan = planOf(pick);
            // The pick's day: tonight, or the later date a save is for.
            const day = pickDay(pick, tonight.now), later = day !== today, onDay = !!plan && plan.planDate === day;
            const planLine = plan && (onDay ? (later ? `Planned ${shortDay(day)}` : "On tonight's plan") : plan.planDate ? `Planned ${shortDay(plan.planDate)}` : "Planned");
            const state = pick.place ? states.get(pick.place.id) : null, doing = pendingPick?.id === pick.id ? pendingPick.action : "";
            const canSave = pick.kind === "place" && pick.place && !plan && state !== "done";
            const away = pick.km == null ? "" : `${awayText(pick.km, miles)} away`;
            const reasons = pick.reasons.map((r) => r.text);
            // Closed, one reason. Open, all there is to say.
            const lines = open ? [planLine, [pick.line, away].filter(Boolean).join(", "), ...reasons] : [planLine || reasons[0] || pick.line || away];
            const spot = placeOf(pick);
            return (
              <li key={pick.id} className={`${open ? "is-open" : ""}${spot ? "" : " is-bare"}`}>
                <button type="button" className="tn-pick" aria-expanded={open} onClick={() => setOpenId(open ? null : pick.id)}>
                  {spot && <Shape place={spot} state={open ? state || (pick.save ? "saved" : null) : null} size={open ? 64 : 54} />}
                  <span><span className={`set${pick.title.length > 22 ? " is-long" : ""}`}>{pick.title}</span>{lines.filter(Boolean).map((line) => <span key={line} className="tn-line">{line}</span>)}</span>
                </button>
                {open && <>
                  {onDay
                    ? !later && <Button disabled={busy} onClick={() => onDone(plan)}>I went</Button>
                    : <Button disabled={busy} onClick={() => onGo(pick)}>{doing === "plan" ? "Planning" : later ? `Go ${weekdayOf(day)}` : "Go tonight"}</Button>}
                  <div className="tn-acts">
                    {canSave && <Word className={state === "saved" ? "word-saved" : ""} disabled={busy || state === "saved"} onClick={() => onSave(pick)}>{state === "saved" ? "Saved" : doing === "save" ? "Saving" : "Save"}</Word>}
                    {pick.spot && <Word href={directions({ ...pick.spot, name: pick.place?.name || pick.event?.venueName || pick.title, address: pick.place?.address || "" })}>Directions</Word>}
                    {pick.event?.url ? <Word href={pick.event.url}>Event page</Word> : !pick.spot && pick.save?.source?.url && <Word href={pick.save.source.url}>Open link</Word>}
                    <Word onClick={() => { tonight.notTonight(pick.id); setOpenId(null); }}>Not tonight</Word>
                  </div>
                </>}
              </li>
            );
          })}
        </ol>
        <p className="tn-hours">Opening hours are not checked, so look before you go.</p>
      </div>}
      <footer className="tn-foot">
        {choosing ? <span /> : <Word side="left" disabled={!tonight.pool} onClick={() => { tonight.more(); setOpenId(null); }}>{picks.length < 3 ? "More" : "Three others"}</Word>}
        <Word side="right" aria-expanded={choosing} onClick={() => { setChoosing(!choosing); setAsked(""); setOpenId(null); }}>{choosing ? picks.length ? "Show the places" : "Done" : "Narrow it down"}</Word>
      </footer>
    </section>
  );
}
