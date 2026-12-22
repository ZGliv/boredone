// JournalPage — owner: builder C (with BoardPage, SettingsPage and src/done/).
//
// Contract: takes no props; reads everything from useApp() (src/app/AppContext.js):
//   done (memories, newest first), plans, drafts, actions.visit / edit / remove /
//   addPlan / saveVisit / manual / openEditor, canEdit, navigate, store, journal.
// Plans (the old "Do it" tab) sit at the top, soonest first; memories follow,
// grouped by month. Every plan and memory in local storage shows here.
import React, { useEffect, useState } from "react";
import { useApp } from "../app/AppContext";
import { directions } from "../app/routes";
import useHashTarget from "../app/useHashTarget";
import DraftRecovery from "../app/DraftRecovery";
import { placeForOuting } from "../city/cityPlaces";
import { placeLine } from "../city/placeText";
import { tonightDate } from "../pile/pile";
import MemoryDetail from "../done/MemoryDetail";
import { byMonth, factDate, monthName, shortDay, verdictLabel } from "../done/boardView";
import { Button, PlaceThumb } from "../ui";
import "../done/done.css";
import "./JournalPage.css";

export default function JournalPage() {
  const { done, plans, drafts, actions, canEdit, navigate, store, journal, places, placeById } = useApp();
  // The city's copy of a record's place carries its photo; the record's own does not.
  const cityPlace = (outing) => placeForOuting(outing, places, placeById) || outing.place;
  const [open, setOpen] = useState(null);
  // "#journal/<visit id>" (from the rankings) opens that visit.
  const [target, clearTarget] = useHashTarget("journal");
  useEffect(() => { if (target && done.length) { setOpen(target); clearTarget(); } }, [target, done]);
  const memory = open && done.find((o) => o.id === open);
  if (memory) return <MemoryDetail memory={memory} canEdit={canEdit} actions={actions} onBack={() => setOpen(null)} />;
  // The session day: a plan made for tonight stays "Tonight" until 5 am.
  const today = tonightDate();
  return (
    <div className="journal">
      <header className="page-head">
        <h1 className="page-title">Journal</h1>
        <Button variant="text" icon="back" onClick={() => navigate("passport")}>Passport</Button>
      </header>
      <DraftRecovery store={store} drafts={drafts} draftError={journal.draftError} setDraftError={journal.setDraftError} refreshDrafts={journal.refreshDrafts} canEdit={canEdit} setEditor={actions.openEditor} />

      {plans.length > 0 && (
        <section className="journal-plans">
          <h2 className="t-caps section-label">Planned <span className="t-tab">{plans.length}</span></h2>
          {plans.map((plan) => {
            const when = plan.planDate === today ? "Tonight" : shortDay(plan.planDate);
            return (
              <div key={plan.id} className={`plan-row${plan.planDate === today ? " is-tonight" : ""}`}>
                <button type="button" className="plan-main" disabled={!canEdit} onClick={() => actions.edit(plan)}>
                  <PlaceThumb place={cityPlace(plan)} state="planned" size={44} />
                  <span className="plan-text">
                    <span className="plan-name">{plan.place.name}</span>
                    <span className="plan-detail">{[when, placeLine(plan.place)].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
                <div className="plan-actions">
                  <Button variant="text" className="plan-maps" href={directions(plan.place)} aria-label={`Open ${plan.place.name} in Maps`}>Maps</Button>
                  <Button variant="quiet" icon="check" className="plan-done" disabled={!canEdit} onClick={() => actions.visit(plan)}>Done</Button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {byMonth(done).map((group) => (
        <section key={group.month} className="journal-month">
          <h2 className="t-caps section-label">{monthName(group.month)} <span className="t-tab">{group.items.length}</span></h2>
          {group.items.map((item) => (
            <button key={item.id} type="button" className="entry" onClick={() => setOpen(item.id)}>
              {item.photos[0] ? <img className="entry-photo" src={item.photos[0]} alt="" loading="lazy" /> : <PlaceThumb place={cityPlace(item)} state="done" size={56} className="entry-mark" />}
              <span className="entry-text">
                <span className="entry-name">{item.place.name}</span>
                <span className="entry-facts t-tab">{[factDate(item.visitDate), verdictLabel(item.rating), item.with && `with ${item.with}`].filter(Boolean).join(" · ")}</span>
                {item.notes && <span className="entry-note">{item.notes}</span>}
              </span>
            </button>
          ))}
        </section>
      ))}

      {!plans.length && !done.length && <p className="empty-line">Nothing done yet</p>}
      <div className="journal-add">
        <Button variant="text" icon="add" disabled={!canEdit} onClick={() => actions.manual(true)}>Add memory</Button>
        <Button variant="text" icon="add" disabled={!canEdit} onClick={() => actions.manual(false)}>Add plan</Button>
      </div>
    </div>
  );
}
