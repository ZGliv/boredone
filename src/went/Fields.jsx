import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { normalizeName } from "../cityBoard";
import { hasName, toggleName } from "../done/boardView";
import { validatePlace } from "../model";
import PlaceThumb from "../place/PlaceThumb";
import { Icon, Row } from "../ui";
import "./fields.css";

// The fields a plan and a visit share, each with its label over it.

// The day in words, with the phone's own date picker over it.
//   children: another answer than a day, under it
export function DayLine({ label, words, empty, value, onChange, min, max, disabled = false, required = false, children }) {
  const id = useId();
  return (
    <div className="field">
      <span><label htmlFor={id}>{label}</label></span>
      <div className="input day-line">
        <span className={words ? "" : "is-empty"}>{words || empty}</span><Icon name="down" size={18} />
        <input id={id} type="date" required={required} disabled={disabled} min={min || undefined} max={max} value={value}
          onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* Opens natively on touch. */ } }} onChange={(e) => onChange(e.target.value)} />
      </div>
      {children}
    </div>
  );
}

// Grows with what is written, so a note is never read through a slot.
export function NoteLine({ value, onChange }) {
  const area = useRef(null);
  useLayoutEffect(() => {
    const fit = () => { area.current.style.height = "0"; area.current.style.height = `${area.current.scrollHeight + 2}px`; };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return <label className="field"><span>Note</span><textarea ref={area} className="input note-line" rows={1} maxLength={6000} placeholder="Add a note" value={value} onChange={(e) => onChange(e.target.value)} /></label>;
}

// Who with: people you have been out with before, as chips, and room for a
// name. A record holds 200 letters of names (model.js); one that would not fit
// is refused here and stays in the box, so what is kept can always be saved.
const NAMES = 200;
export function WithLine({ value, people, onChange }) {
  const [person, setPerson] = useState("");
  const known = people.slice(0, 8);
  const extra = (value || "").split(",").map((s) => s.trim()).filter((n) => n && !known.some((k) => k.toLowerCase() === n.toLowerCase()));
  const fits = (name) => hasName(value, name) || toggleName(value, name).length <= NAMES, full = !!person.trim() && !fits(person);
  const add = () => { if (full) return; if (person.trim() && !hasName(value, person)) onChange(toggleName(value, person)); setPerson(""); };
  return (
    <div className="choice with-line" role="group" aria-label="With">
      <span className="choice-label" aria-hidden="true">With</span>
      {known.length + extra.length > 0 && <div className="chips">
        {[...known, ...extra].map((name) => (
          <button key={name} type="button" className="chip" aria-pressed={hasName(value, name)} disabled={!fits(name)} onClick={() => onChange(toggleName(value, name))}>{name}</button>
        ))}
      </div>}
      <input className="input" aria-label="Add a name" placeholder="Add a name" maxLength={60} value={person} onChange={(e) => setPerson(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }} />
      {full && <p className="error-line" role="alert">No room for more names. Put the rest in the note.</p>}
    </div>
  );
}

// A place typed by hand: its name, where it is and what kind of place. A name
// that is on the open city's list offers the place there, since only that one
// counts on the list. The person says so; a name alone proves nothing.
export function TypedPlace({ place, onChange, onListed = onChange }) {
  const { album } = useApp(), typed = normalizeName(place.name), listed = typed && album.stamps.find((s) => normalizeName(s.name) === typed);
  function take(e) {
    // The offer goes away with the press; the form keeps the focus.
    e.currentTarget.closest('[role="dialog"]')?.focus({ preventScroll: true });
    onListed(validatePlace({ ...listed, address: listed.address || place.address }));
  }
  const field = (key, label, max, rest) => <label className="field"><span>{label}</span><input className="input" maxLength={max} value={place[key]} onChange={(e) => onChange({ ...place, [key]: e.target.value })} {...rest} /></label>;
  return <>
    {field("name", "Name of the place", 180, { required: true, ...(place.name ? {} : { "data-autofocus": true }) })}
    {listed && <Row className="typed-listed" lead={<PlaceThumb place={listed} size={44} />} title={`Use ${listed.name}`} detail={`On the ${album.name} list`} onClick={take} />}
    {field("address", "Where it is", 600)}
    {field("category", "What kind of place", 100)}
  </>;
}
