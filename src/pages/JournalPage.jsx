// Your journal: what you planned, soonest first, then every visit by month,
// newest first. Takes no props; reads useApp() (src/app/AppContext.js). Every
// plan and visit in local storage shows here, and drafts left unfinished.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { directions } from "../app/routes";
import useHashTarget from "../app/useHashTarget";
import DraftRecovery from "../app/DraftRecovery";
import SidePage, { PlacesMap } from "../album/SidePage";
import { placeForOuting } from "../city/cityPlaces";
import { placeLine } from "../city/placeText";
import { tonightDate } from "../pile/pile";
import MemoryDetail from "../done/MemoryDetail";
import { byMonth, factDate, longDay, monthName, visitFacts } from "../done/boardView";
import Shape from "../shapes/Shape";
import { Button, Row, Word } from "../ui";
import "./JournalPage.css";

export default function JournalPage() {
  const { done, plans, drafts, actions, canEdit, ready, store, journal, places, placeById } = useApp();
  // The city's copy of a record's place carries its outline; the record's own does not.
  const cityPlace = (outing) => placeForOuting(outing, places, placeById) || outing.place;
  const spots = useMemo(() => done.map(cityPlace), [done, places, placeById]);
  const [open, setOpen] = useState(null), left = useRef(null);
  // "#journal/<visit id>" (from the rankings) opens that visit.
  const [target, clearTarget] = useHashTarget("journal");
  useEffect(() => { if (target && done.length) { setOpen(target); clearTarget(); } }, [target, done]);
  const memory = open && done.find((o) => o.id === open);
  // A visit opens at its top; going back returns to where you were in the list.
  useLayoutEffect(() => {
    if (memory) { window.scrollTo(0, 0); document.querySelector(".memory .page-title")?.focus({ preventScroll: true }); return; }
    if (!left.current) return;
    window.scrollTo(0, left.current.y);
    document.getElementById(`visit-${left.current.id}`)?.focus({ preventScroll: true });
    left.current = null;
  }, [memory?.id]);
  if (memory) return <MemoryDetail memory={memory} place={cityPlace(memory)} canEdit={canEdit} actions={actions} onBack={() => setOpen(null)} />;
  // The session day: a plan made for tonight stays "Tonight" until 5 am.
  const today = tonightDate(), empty = ready && !plans.length && !done.length && !drafts.length;
  return (
    <SidePage title="Journal" empty={empty} map={<PlacesMap places={spots} state="done" />}>
      <Button disabled={!canEdit} onClick={() => actions.manual(true)}>Add a visit</Button>
      <Word side="left" className="under-slab" disabled={!canEdit} onClick={() => actions.manual(false)}>Add a plan</Word>
      <DraftRecovery store={store} drafts={drafts} unread={journal.unread} draftError={journal.draftError} setDraftError={journal.setDraftError} refreshDrafts={journal.refreshDrafts} canEdit={canEdit} setEditor={actions.openEditor} />
      {empty && <p className="empty-line">When you have been somewhere, press “I went” on its page and it is kept here.</p>}

      {plans.length > 0 && (
        <section>
          <h2 className="t-caps">Planned</h2>
          {plans.map((plan) => (
            <div key={plan.id} className="plan">
              <Row lead={<Shape place={cityPlace(plan)} state="planned" size={56} />} title={plan.place.name} disabled={!canEdit} onClick={() => actions.edit(plan)}
                detail={<><b className="plan-when">{plan.planDate === today ? "Tonight" : longDay(plan.planDate) || "Any day"}</b>{placeLine(cityPlace(plan))}</>} />
              <div className="words plan-words">
                <Word disabled={!canEdit} onClick={() => actions.visit(plan)} aria-label={`I went to ${plan.place.name}`}>I went</Word>
                <Word href={directions(plan.place)} aria-label={`Directions to ${plan.place.name}`}>Directions</Word>
              </div>
            </div>
          ))}
        </section>
      )}

      {byMonth(done).map((group) => (
        <section key={group.month}>
          <h2 className="t-caps">{monthName(group.month)}</h2>
          {group.items.map((item) => (
            <button key={item.id} id={`visit-${item.id}`} type="button" className={`entry${item.photos[0] ? " has-photo" : ""}`} onClick={() => { left.current = { y: window.scrollY, id: item.id }; setOpen(item.id); }}>
              {item.photos[0] ? <img src={item.photos[0]} alt="" loading="lazy" /> : <Shape place={cityPlace(item)} state="done" size={56} />}
              <span className="entry-text">
                <span className="entry-name set">{item.place.name}</span>
                <span className="entry-facts">{visitFacts(item, factDate(item.visitDate))}</span>
                {item.notes && <span className="entry-note">{item.notes}</span>}
              </span>
            </button>
          ))}
        </section>
      ))}
    </SidePage>
  );
}
