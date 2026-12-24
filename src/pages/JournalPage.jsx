// Your journal: what you planned, soonest first, then every visit by month,
// newest first, and last the ones from some time ago. Takes no props; reads
// useApp() (src/app/AppContext.js). Every plan and visit in local storage shows
// here, and drafts left unfinished.
import React, { useEffect, useState } from "react";
import { useApp } from "../app/AppContext";
import { directions } from "../app/routes";
import useHashTarget from "../app/useHashTarget";
import DraftRecovery from "../app/DraftRecovery";
import MapCredit from "../album/MapCredit";
import { placeForOuting } from "../city/cityPlaces";
import { kindLabel, placeLine } from "../city/placeText";
import { isLongAgo } from "../model";
import { tonightDate } from "../pile/pile";
import MemoryDetail from "../done/MemoryDetail";
import { byMonth, longDay, monthName, shortDay, verdictLabel, visitFacts } from "../done/boardView";
import PlacePhoto from "../place/PlacePhoto";
import PlaceThumb from "../place/PlaceThumb";
import { useLooks } from "../place/looks.js";
import { Button, PageHead } from "../ui";
import "./JournalPage.css";

export default function JournalPage() {
  const { done, plans, drafts, actions, canEdit, ready, store, journal, places, placeById } = useApp();
  // The city's copy of a record's place carries its photo; the record's own does not.
  const looks = useLooks(done), planLooks = useLooks(plans);
  const cityPlace = (outing) => placeForOuting(outing, places, placeById) || (outing.visitDate ? looks : planLooks)(outing);
  const [open, setOpen] = useState(null);
  // "#journal/<visit id>" (from the rankings) opens that visit.
  const [target, clearTarget] = useHashTarget("journal");
  useEffect(() => { if (target && done.length) { setOpen(target); clearTarget(); } }, [target, done]);
  const memory = open && done.find((o) => o.id === open);
  // The session day: a plan made for tonight stays "Tonight" until 5 am.
  const today = tonightDate(), empty = ready && !plans.length && !done.length && !drafts.length;
  const add = <><Button disabled={!canEdit} onClick={() => actions.manual(true)}>Add a visit</Button><Button kind="plain" disabled={!canEdit} onClick={() => actions.manual(false)}>Add a plan</Button></>;
  return (
    <>
      {/* A visit opens over the list, which stays where it was. */}
      <div inert={memory ? "" : undefined}>
        <PageHead title="Journal" back={["you", "You"]} />
        {empty ? <div className="empty"><p>When you have been somewhere, press “I went” on its page and it is kept here.</p><div className="actions">{add}</div></div> : <div className="actions">{add}</div>}
        <DraftRecovery store={store} drafts={drafts} unread={journal.unread} draftError={journal.draftError} setDraftError={journal.setDraftError} refreshDrafts={journal.refreshDrafts} canEdit={canEdit} setEditor={actions.openEditor} />

        {plans.length > 0 && (
          <section aria-label="Planned">
            <h2 className="group-title">Planned</h2>
            <ul className="cards">
              {plans.map((plan) => (
                <li key={plan.id} className="card plan">
                  <div className="card-head">
                    <PlaceThumb place={cityPlace(plan)} />
                    <div>
                      <span className="eyebrow">{plan.planDate === today ? "Tonight" : longDay(plan.planDate) || "Any day"}</span>
                      <h3><button type="button" disabled={!canEdit} onClick={() => actions.edit(plan)}>{plan.place.name}</button></h3>
                      <p className="card-line">{placeLine(cityPlace(plan))}</p>
                    </div>
                  </div>
                  <div className="actions">
                    <Button kind="plain" disabled={!canEdit} onClick={() => actions.visit(plan)} aria-label={`I went to ${plan.place.name}`}>I went</Button>
                    <Button kind="plain" href={directions(plan.place)} aria-label={`Directions to ${plan.place.name}`}>Directions</Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {byMonth(done).map((group) => (
          <section key={group.month} aria-label={monthName(group.month)}>
            <h2 className="group-title">{monthName(group.month)}<small>{group.items.length} {group.items.length === 1 ? "visit" : "visits"}</small></h2>
            <ul className="spots">
              {group.items.map((item) => {
                const verdict = verdictLabel(item.rating), who = visitFacts({ with: item.with });
                return (
                  <li key={item.id}>
                    <button type="button" className="spot entry" onClick={() => setOpen(item.id)}>
                      <PlaceThumb place={cityPlace(item)} own={item.photos[0]} size={84} />
                      <span className="spot-main">
                        <span className="spot-name">{item.place.name}</span>
                        <span className="spot-facts">{isLongAgo(item.visitDate) ? kindLabel(item.place.category) || "Visit" : shortDay(item.visitDate)}{verdict && <> · <span className="state">{verdict}</span></>}</span>
                        {who && <span className="spot-line">{who[0].toUpperCase() + who.slice(1)}</span>}
                        {item.notes && <span className="spot-line">{item.notes}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <MapCredit className="note" />
      </div>
      {memory && <MemoryDetail key={memory.id} memory={memory} place={cityPlace(memory)} canEdit={canEdit} actions={actions} onBack={() => setOpen(null)} />}
    </>
  );
}
