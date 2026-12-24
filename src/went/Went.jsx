// "I went": one screen that writes the visit down and, by asking which of two
// you liked more, gives the place its spot among the others. App renders it for
// a new visit, for a plan or save you have now been to, and for a visit you are
// editing. Closing it keeps what was typed as a draft, listed in the Journal;
// only the green button writes the journal.
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useApp } from "../app/AppContext";
import Panel from "../app/Panel";
import { numbersAt, openingSpot, overruled, placeAt, RANK_GROUPS, rankGroup, rankRows, spotOf, tierOf, verdictAt } from "../album/ranks.js";
import { placeForOuting } from "../city/cityPlaces";
import { lookOf } from "../place/looks.js";
import { VERDICTS } from "../done/boardView";
import { isLongAgo, LONG_AGO, MAX_PHOTOS, SOME_TIME, localDate } from "../model";
import PlaceThumb from "../place/PlaceThumb";
import Compare from "../rank/Compare";
import useScreen from "../place/useScreen";
import { Button, Icon, IconButton, Row, SegmentedControl } from "../ui";
import useBackStep from "../ui/useBackStep.js";
import { shortVisitDay, visitDay } from "./days.js";
import { DayLine, NoteLine, TypedPlace, WithLine } from "./Fields";
import useOutingForm, { canEdit } from "./useOutingForm";
import "./went.css";

export default function Went(props) {
  const editable = canEdit(props);
  useEffect(() => { if (!editable) props.onClose?.(); }, [editable]);
  return editable ? <Visit {...props} /> : null;
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Visit({ people = [], ranks, onRanks, preserveDate = false, ...props }) {
  const { outing } = props, { outings, places, placeById } = useApp();
  const chosen = useRef(0);
  const { draft, update, error, busy, photoBusy, dismiss, addPhotos, submit, conflict } = useOutingForm({ ...props,
    onSaved: (saved) => { if (chosen.current >= 0) onRanks((now) => placeAt(now, outings, saved, chosen.current)); } });
  useBackStep(() => { if (busy) return false; dismiss(); });
  const { place, rating } = draft, typed = place.source === "You", editing = outings.some((o) => o.id === outing.id && o.status === "visited");
  // The city's copy of a place knows its photo; a visit's own may not.
  const listed = (o) => placeForOuting(o, places, placeById) || lookOf(o);
  const groupName = RANK_GROUPS.find((g) => g.id === rankGroup(place)).name, rows = useMemo(() => rankRows(ranks, outings, draft), [ranks, outings, place, rating]);

  // Where a verdict puts it until you say (spot null): back where the place was,
  // or first of its verdict; else nowhere yet, and the others there are rivals.
  const rivals = useMemo(() => rows.filter((r) => r.tier === tierOf(rating)).map((r) => r.outing), [rows, rating]);
  const opening = useMemo(() => (rating ? spotOf(ranks, outings, draft) ?? (rivals.length ? -1 : openingSpot(rows, rating)) : -1), [rows, rating]);
  const [spot, setSpot] = useState(null), [skipped, setSkipped] = useState(false), [whole, setWhole] = useState(false);
  // A newer visit here says something else: this one gets no spot, so none is offered.
  const older = useMemo(() => overruled(outings, draft), [outings, place, rating, draft.visitDate]);
  // The rows can change under a spot (another tab, a kind typed by hand). Once
  // it is being saved it holds, whatever the journal then says.
  const held = Math.min(spot ?? opening, rows.length), at = busy ? chosen.current : !rating || older ? -1 : held >= 0 && verdictAt(rows, held, rating) === rating ? held : opening;
  chosen.current = at;
  // No number while one you liked more still waits for its own.
  const numbers = useMemo(() => (at < 0 ? new Map() : numbersAt(ranks, outings, draft, at)), [ranks, outings, place, rating, draft.visitDate, at]);
  const own = numbers.get(draft.id), rank = own ? `#${own}` : "", locked = busy || photoBusy, unsettled = !!rating && !older && at < 0;

  // Rows slide to their new spots. With the arrows the page moves along, so
  // the arrow stays under your finger.
  const screen = useScreen(dismiss), list = useRef(null), was = useRef(null), order = useRef(null), form = useId();
  const items = () => [...(list.current?.children || [])];
  function remember(follow = false) { was.current = { follow, tops: new Map(items().map((li) => [li.dataset.id, li.getBoundingClientRect().top])) }; }
  useLayoutEffect(() => {
    if (!was.current) return;
    const { follow, tops } = was.current;
    was.current = null;
    items().forEach((li) => li.getAnimations().forEach((a) => a.cancel()));
    const slot = list.current?.querySelector(".is-slot");
    if (follow && slot) slot.closest(".panel-scroll").scrollTop += slot.getBoundingClientRect().top - tops.get(slot.dataset.id);
    if (still()) return;
    for (const li of items()) {
      const by = tops.get(li.dataset.id) - li.getBoundingClientRect().top;
      if (by) li.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  }, [at, whole]);
  // The question, or once it is answered the order, comes into view, and takes
  // the focus when what had it is gone.
  const asking = unsettled && !skipped, asked = useRef(asking);
  useLayoutEffect(() => {
    if (asked.current === asking) return;
    asked.current = asking;
    if (document.activeElement === document.body) order.current?.focus({ preventScroll: true });
    order.current?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
  }, [asking]);
  // Opened at the foot of a small phone, the fields would all be out of sight.
  const more = useRef(null);
  function unfold() {
    flushSync(() => setDetails(!open));
    more.current?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
  }
  function choose(value) {
    remember();
    setSkipped(false);
    if (tierOf(rating) === value) { update({ rating: 0 }); return; }
    setSpot(null);
    update({ rating: value });
  }
  function move(next, follow) {
    if (next < 0 || next > rows.length) return;
    remember(follow);
    const verdict = verdictAt(rows, next, rating);
    if (verdict === rating) { setSpot(next); return; }
    // One that was only there to compare with goes with the verdict.
    const kept = new Set(rankRows(ranks, outings, { ...draft, rating: verdict }).map((r) => r.outing.id));
    setSpot(rows.slice(0, next).filter((r) => kept.has(r.outing.id)).length);
    update({ rating: verdict });
  }

  // Said aloud in place of a number, so the arrows are still heard to move it.
  const beside = at > 0 ? `, below ${rows[at - 1].outing.place.name}` : rows.length ? `, above ${rows[0].outing.place.name}` : "";
  const save = busy ? "Saving" : rank ? `Save as ${rank}` : at >= 0 ? "Save" : unsettled ? "Save, rank later" : "Just save it";
  // The rest of the visit waits behind one row, open when there is something in it.
  const [details, setDetails] = useState(!!(draft.photos.length || draft.with || draft.notes)), open = details || !draft.visitDate;
  // Two either side of this place are enough to see where it landed.
  const from = whole ? 0 : Math.max(0, at - 2), to = whole ? rows.length : at + 2;
  const maxDate = preserveDate && outing.visitDate > localDate() ? outing.visitDate : localDate();

  return (
    <Panel ref={screen} modal className="went" role="dialog" aria-modal="true" label={`Your visit to ${place.name || "a place"}`} onClose={() => dismiss()} foot={<>
      {error && <p className="error-line" role="alert">{error}</p>}
      <div className="actions">
        <Button type="submit" form={form} disabled={locked}>{save}</Button>
        {conflict && <Button kind="plain" disabled={locked} onClick={() => submit(null, true)}>Save as new</Button>}
      </div>
    </>}>
      <header className="page-head">
        <div className="went-name">
          {!typed && <PlaceThumb place={listed(draft)} own={draft.photos[0]} />}
          <h1 className="page-title">{!typed ? place.name : editing ? "Your visit" : "Add a visit"}</h1>
        </div>
        <IconButton icon="close" label="Close" disabled={busy} onClick={() => dismiss()} />
      </header>
      <form id={form} onSubmit={submit}>
        <fieldset className="form-fields" disabled={locked}>
          {typed && <TypedPlace place={place} onChange={(next) => update({ place: next })} onListed={(next) => { setSpot(null); update({ place: next }); }} />}
          <div className="field">
            <span aria-hidden="true">How was it?</span>
            <SegmentedControl label="How was it?" options={VERDICTS} value={tierOf(rating)} onChange={choose} />
          </div>
          {/* Which one you liked more, then where that puts it. */}
          {older && <p className="note">Your newest visit here says otherwise, and that one sets the spot.</p>}
          {(unsettled || at >= 0) && <section ref={order} className="went-order" tabIndex={-1} aria-label={asking ? undefined : `Where it ranks: ${groupName}`}>
            {asking && <Compare key={`${tierOf(rating)}:${rivals.map((o) => o.id)}`} place={typed ? place : listed(draft)} own={draft.photos[0]} rivals={rivals} look={listed}
              onPlaced={(i) => setSpot(rows.findIndex((r) => r.tier === tierOf(rating)) + i)} onSkip={() => setSkipped(true)} />}
            {!asking && at < 0 && <p className="note went-later">No spot yet. You can put it in order later, under You. <Button kind="text" onClick={() => setSkipped(false)}>Do it now</Button></p>}
            {at >= 0 && <>
              <h2 className="group-title">Where it ranks<small>{groupName}</small></h2>
              {props.recovery && rows.length > 0 && <p className="note">An unfinished visit does not keep the spot you chose, so check it here.</p>}
              <ol ref={list} className="rows">
                {rows.slice(from, at).map((row, i) => other(row, from + i, from + i))}
                <li key="slot" data-id="slot" className="is-slot">
                  <Row lead={<><b>{own}</b><PlaceThumb place={typed ? place : listed(draft)} own={draft.photos[0]} size={40} /></>} title={place.name || "This place"} trail={rows.length > 0 && <>
                    <IconButton icon="up" label="Move up" aria-disabled={at === 0} onClick={() => move(at - 1, true)} />
                    <IconButton icon="down" label="Move down" aria-disabled={at === rows.length} onClick={() => move(at + 1, true)} />
                  </>} />
                </li>
                {rows.slice(at, to).map((row, i) => other(row, at + i, at + i + 1))}
              </ol>
              {!own && <p className="note">Its number comes when the ones you liked more are in order.</p>}
              {(from > 0 || to < rows.length) && <Button kind="text" onClick={() => { remember(true); setWhole(true); }}>Show all {rows.length + 1}</Button>}
            </>}
            <span className="sr-only" role="status">{at < 0 ? "" : own ? `${rank} of ${rows.length + 1}` : `No number yet${beside}`}</span>
          </section>}

          <Row className="went-more" title="Date, photos, who with, a note" aria-expanded={open} trail={<>{shortVisitDay(draft.visitDate)}<Icon name={open ? "up" : "down"} size={18} /></>} onClick={unfold} />
          {open && <>
            <div ref={more} className="field" role="group" aria-label="Photos">
              <span aria-hidden="true">Photos</span>
              <div className="went-photos">
                {draft.photos.map((src, i) => (
                  <figure key={src.slice(-40) + i}>
                    <img src={src} alt={`Photo ${i + 1}`} />
                    <IconButton icon="close" label={`Remove photo ${i + 1}`} onClick={() => update({ photos: draft.photos.filter((_, n) => n !== i) })} />
                  </figure>
                ))}
                {draft.photos.length < MAX_PHOTOS && (
                  <label className="went-add"><Icon name="camera" size={22} /><span>{photoBusy ? "Preparing" : "Add photos"}</span>
                    <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addPhotos} /></label>
                )}
              </div>
            </div>
            <DayLine label="Date" words={visitDay(draft.visitDate)} empty="Add the date" required={!isLongAgo(draft.visitDate)} max={maxDate} value={isLongAgo(draft.visitDate) ? "" : draft.visitDate} onChange={(visitDate) => update({ visitDate })}>
              {!isLongAgo(draft.visitDate) && <Button kind="text" className="long-ago" onClick={() => update({ visitDate: LONG_AGO })}>{SOME_TIME}</Button>}
            </DayLine>
            <WithLine value={draft.with} people={people} onChange={(value) => update({ with: value })} />
            <NoteLine value={draft.notes} onChange={(notes) => update({ notes })} />
          </>}
        </fieldset>
      </form>
    </Panel>
  );

  // Another place in the order. Pressing it puts this visit at its number.
  //   shown: the spot it has now, from 0
  function other({ outing: o }, i, shown) {
    return (
      <li key={o.id} data-id={o.id}>
        <Row aria-label={`${numbers.get(o.id) ? `${numbers.get(o.id)}, ` : ""}${o.place.name}. Put this visit here`} lead={<><b>{numbers.get(o.id)}</b><PlaceThumb place={listed(o)} own={o.photos[0]} size={40} /></>} title={o.place.name} onClick={() => move(shown)} />
      </li>
    );
  }
}
