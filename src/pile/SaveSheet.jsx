import React, { useEffect, useMemo, useRef, useState } from "react";
import { placeLine } from "../city/placeText";
import { awayText } from "../map/homeText.js";
import Shape from "../shapes/Shape";
import { Row, Sheet, Word } from "../ui";
import { DayLine } from "../went/Fields";
import { fromLine, kmFrom, savedText, searchPlaces, sourceName } from "./pile";
import { longDay } from "../done/boardView";

// Searching the current city's places by name.
function FindPlace({ places, near, miles, cityName, onPick, focus = false }) {
  const [query, setQuery] = useState("");
  const input = useRef(null);
  // After the sheet has placed focus (its layout effect), so this wins.
  useEffect(() => { if (focus) input.current?.focus({ preventScroll: true }); }, []);
  const results = useMemo(() => searchPlaces(places, query, { near }), [places, query, near]);
  const facts = (place) => { const km = kmFrom(near, place); return [placeLine(place), km === null ? "" : `${awayText(km, miles)} away`].filter(Boolean).join(", "); };
  return (
    <div className="pile-search">
      <label className="field">
        <span>Find it in {cityName}</span>
        <input id="pile-search-input" ref={input} type="search" placeholder="Name of the place" autoComplete="off" enterKeyHint="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {query && <Word onClick={() => { setQuery(""); input.current?.focus(); }}>Clear</Word>}
      {results.length > 0 && (
        <ul className="pile-list">
          {results.map((place) => (
            <li key={place.id}><Row lead={<Shape place={place} size={44} />} title={place.name} detail={facts(place)} onClick={() => onPick(place)} /></li>
          ))}
        </ul>
      )}
      {query.trim().length >= 2 && !results.length && <p className="empty-line">Nothing by that name in {cityName}.</p>}
    </div>
  );
}

// Where a save came from: its link as a word, what it said, and its dates.
// The place's own page shows it too.
export function SaveNotes({ save, now, canEdit, onDates }) {
  const source = save.source || {};
  return <>
    {source.text && <blockquote className="pile-quote">{source.text}</blockquote>}
    {source.url
      ? <Word href={source.url} rel="noreferrer noopener" sub={savedText(save, now)}>{sourceName(save)}</Word>
      : <p className="pile-facts">{fromLine(save, now)}</p>}
    <div className="pile-dates">
      <DayLine label="Date" words={longDay(source.eventDate)} empty="Add a date" value={source.eventDate || ""} disabled={!canEdit} onChange={(eventDate) => onDates({ eventDate })} />
      {(source.eventDate || source.expiresAt) && <DayLine label="Last day" words={source.expiresAt && `Until ${longDay(source.expiresAt)}`} empty="Add a last day" min={source.eventDate} value={source.expiresAt || ""} disabled={!canEdit} onChange={(expiresAt) => onDates({ expiresAt })} />}
    </div>
  </>;
}

// A save with no place yet, or with the wrong one: finding it.
export default function SaveSheet({ save, near, miles, now, cityName, places, canEdit, finding, busy, onDates, onPick, onLookUp, onRemove, onClose }) {
  const source = save.source || {}, placed = !!save.place;
  return (
    <Sheet title={placed ? "Where is it really?" : source.text ? "No place yet" : sourceName(save)} onClose={onClose} className="pile-sheet">
      {placed ? <p className="pile-from">Saved as {save.place.name}.</p> : <SaveNotes save={save} now={now} canEdit={canEdit} onDates={onDates} />}
      {canEdit && <FindPlace focus={finding} places={places} near={near} miles={miles} cityName={cityName} onPick={async (next) => { if (await onPick(next)) onClose(); }} />}
      {canEdit && !placed && <div className="words">
        {(source.url || source.text) && <Word onClick={onLookUp} disabled={busy}>{busy ? <span className="pile-reading">Reading</span> : "Look it up again"}</Word>}
        <Word onClick={onRemove}>Delete</Word>
      </div>}
    </Sheet>
  );
}
