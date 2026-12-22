// "I went": one screen that writes the visit down and gives the place its spot
// among the others. App renders it for a new visit, for a plan or save you have
// now been to, and for a visit you are editing. "Undo" keeps what was typed as
// a draft, listed in the Journal; only the slab writes the journal.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { openingSpot, ordinal, overruled, placeAt, RANK_GROUPS, rankGroup, rankRows, spotOf, tierOf, verdictAt } from "../album/ranks.js";
import { placeForOuting } from "../city/cityPlaces";
import { VERDICTS } from "../done/boardView";
import { MAX_PHOTOS, localDate } from "../model";
import useScreen from "../place/useScreen";
import { PlacesMap, useWide } from "../album/SidePage";
import Ground from "../shapes/Ground";
import Shape from "../shapes/Shape";
import { Button, SegmentedControl, Word } from "../ui";
import useBackStep from "../ui/useBackStep.js";
import { visitDay } from "./days.js";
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
  const { place, rating } = draft, typed = place.source === "You", wide = useWide(), editing = outings.some((o) => o.id === outing.id && o.status === "visited");
  // The city's copy of a place knows its outline; a visit's own does not.
  const drawn = (o) => placeForOuting(o, places, placeById) || o.place;
  const group = rankGroup(place), rows = useMemo(() => rankRows(ranks, outings, draft), [ranks, outings, place]);

  // Where a verdict puts it until you move it (spot null): back where the place
  // was, or the middle of that verdict's.
  const opening = useMemo(() => (rating ? spotOf(ranks, outings, draft) ?? openingSpot(rows, rating) : -1), [rows, rating]);
  const [spot, setSpot] = useState(null);
  // A newer visit here says something else: this one gets no spot, so none is offered.
  const older = useMemo(() => overruled(outings, draft), [outings, place, rating, draft.visitDate]);
  // The rows can change under a spot (another tab, a kind typed by hand). Once
  // it is being saved it holds, whatever the journal then says.
  const held = Math.min(spot ?? opening, rows.length), at = busy ? chosen.current : !rating || older ? -1 : verdictAt(rows, held, rating) === rating ? held : opening;
  chosen.current = at;
  const rank = at < 0 ? "Been" : ordinal(at + 1), locked = busy || photoBusy;

  // Rows slide to their new spots. With the arrows the page moves along, so
  // the arrow stays under your finger.
  const screen = useScreen(dismiss), list = useRef(null), was = useRef(null);
  const items = () => [...(list.current?.children || [])];
  function remember(follow = false) { was.current = { follow, tops: new Map(items().map((li) => [li.dataset.id, li.getBoundingClientRect().top])) }; }
  useLayoutEffect(() => {
    if (!was.current) return;
    const { follow, tops } = was.current;
    was.current = null;
    items().forEach((li) => li.getAnimations().forEach((a) => a.cancel()));
    const slot = list.current?.querySelector(".is-slot");
    if (follow && slot) screen.current.scrollTop += slot.getBoundingClientRect().top - tops.get(slot.dataset.id);
    if (still()) return;
    for (const li of items()) {
      const by = tops.get(li.dataset.id) - li.getBoundingClientRect().top;
      if (by) li.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  }, [at]);
  function choose(value) {
    remember();
    if (tierOf(rating) === value) { update({ rating: 0 }); return; }
    setSpot(null);
    update({ rating: value });
  }
  function move(next, follow) {
    if (next < 0 || next > rows.length) return;
    remember(follow);
    setSpot(next);
    const verdict = verdictAt(rows, next, rating);
    if (verdict !== rating) update({ rating: verdict });
  }

  // The slab lies at the foot of the screen until its own spot is in view.
  const slab = useRef(null), [inView, setInView] = useState(false);
  useEffect(() => {
    if (!slab.current) { setInView(false); return; }
    const observer = new IntersectionObserver(([entry]) => setInView(entry.intersectionRatio > 0.9), { root: screen.current, threshold: [0, 0.9, 1] });
    observer.observe(slab.current);
    return () => observer.disconnect();
  }, [at < 0]);
  const save = busy ? "Saving" : at < 0 ? "Just save it" : `Keep it ${rank}`;
  const maxDate = preserveDate && outing.visitDate > localDate() ? outing.visitDate : localDate();
  const photo = (src, i) => (
    <figure key={src.slice(-40) + i}>
      <img src={src} alt={`Photo ${i + 1}`} />
      <Word aria-label={`Remove photo ${i + 1}`} onClick={() => update({ photos: draft.photos.filter((_, n) => n !== i) })}>Remove</Word>
    </figure>
  );
  const adder = (words, className) => (
    <label className={className}><span>{photoBusy ? "Preparing" : words}</span>
      <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addPhotos} /></label>
  );

  return (
    <section ref={screen} className="went" role="dialog" aria-modal="true" aria-label={`Your visit to ${place.name || "a place"}`} tabIndex={-1}>
      <div className={`went-ground${typed ? " is-typed" : ""}`}>
        {!typed ? <Ground place={drawn(draft)} state="done" label={rank} fill={0.8} corner /> : wide && <PlacesMap places={[]} state="" />}
        <Word side="right" over className="went-leave" disabled={busy} onClick={dismiss}>{editing || typed ? "Cancel" : "Undo"}</Word>
      </div>
      <form className="went-form" onSubmit={submit}>
        <fieldset disabled={locked}>
          {typed ? <TypedPlace place={place} onChange={(next) => update({ place: next })} onListed={(next) => { setSpot(null); update({ place: next }); }} /> : <h1 className="set went-ask">How was {place.name}?</h1>}
          <SegmentedControl className="went-verdicts" label="How was it?" options={VERDICTS} value={tierOf(rating)} onChange={choose} />
          <div className="went-facts">
            {draft.photos.length ? photo(draft.photos[0], 0) : adder("Add a photo", "went-add")}
            <div>
              <DayLine label="Date" words={visitDay(draft.visitDate)} empty="Add the date" required max={maxDate} value={draft.visitDate} onChange={(visitDate) => update({ visitDate })} />
              <NoteLine value={draft.notes} onChange={(notes) => update({ notes })} />
              {draft.photos.length > 0 && draft.photos.length < MAX_PHOTOS && adder("Add another photo", "on-line went-more")}
            </div>
          </div>
          {draft.photos.length > 1 && <div className="went-photos">{draft.photos.slice(1).map((src, i) => photo(src, i + 1))}</div>}
          <WithLine value={draft.with} people={people} onChange={(value) => update({ with: value })} />

          {(rows.length > 0 || at >= 0) && <section className="went-order" aria-label={RANK_GROUPS.find((g) => g.id === group).name}>
            <h2 className="t-caps">{RANK_GROUPS.find((g) => g.id === group).name}</h2>
            {at >= 0 && props.recovery && rows.length > 0 && <p>An unfinished visit does not keep the spot you chose, so check it here.</p>}
            {at < 0 && <p>{older ? "Your newest visit here says otherwise, and that one sets the spot." : "Say how it was, or press the place it beats."}</p>}
            {!older && <ol ref={list}>
              {rows.slice(0, Math.max(0, at)).map((row, i) => other(row, i, i))}
              {at >= 0 && (
                <li key="slot" data-id="slot" className="is-slot">
                  <b className="set">{at + 1}</b><Shape place={typed ? place : drawn(draft)} state="done" size={44} /><span className={`set${place.name.length > 18 ? " is-long" : ""}`}>{place.name || "This place"}</span>
                  <button type="button" aria-label="Move up" aria-disabled={at === 0} onClick={() => move(at - 1, true)}><Stroke d="M11 21V3M3.500 10.500L11 3L18.500 10.500" /></button>
                  <button type="button" aria-label="Move down" aria-disabled={at === rows.length} onClick={() => move(at + 1, true)}><Stroke d="M11 1V19M3.500 11.500L11 19L18.500 11.500" /></button>
                  <Button ref={slab} type="submit" ink className="went-keep">{save}</Button>
                </li>
              )}
              {rows.slice(Math.max(0, at)).map((row, i) => other(row, Math.max(0, at) + i, Math.max(0, at) + i + (at < 0 ? 0 : 1)))}
            </ol>}
            <span className="sr-only" role="status">{at < 0 ? "" : `${rank} of ${rows.length + 1}`}</span>
          </section>}
        </fieldset>
        {(error || !inView) && (
          <div className="went-foot">
            {error && <p className="form-error" role="alert">{error}</p>}
            {conflict && <div className="went-both"><Word side="left" disabled={locked} onClick={() => submit(null, true)}>Save as new</Word></div>}
            {!inView && <Button type="submit" ink className={at >= 0 ? "went-keep" : ""} disabled={locked} aria-hidden={at >= 0 || undefined} tabIndex={at >= 0 ? -1 : undefined}>{save}</Button>}
          </div>
        )}
      </form>
    </section>
  );

  // Another place in the order. Pressing it puts this visit at its number.
  //   i: its row; shown: the number it has now, from 0
  function other({ outing: o }, i, shown) {
    return (
      <li key={o.id} data-id={o.id}>
        <button type="button" aria-label={`${shown + 1}, ${o.place.name}. Put this visit here`} onClick={() => move(shown)}>
          <b className="set">{shown + 1}</b><Shape place={drawn(o)} state="done" size={34} /><span className="set">{o.place.name}</span>
        </button>
      </li>
    );
  }
}

const Stroke = ({ d }) => <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d={d} /></svg>;
