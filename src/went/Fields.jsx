import React, { useLayoutEffect, useRef, useState } from "react";
import { hasName, toggleName } from "../done/boardView";
import "./fields.css";

// The lines a plan and a visit are both written on. Each stands on a straight
// line that runs off the right edge of the screen.

// The day in words, with the phone's own date picker behind it.
export function DayLine({ label, words, empty, value, onChange, min, max, disabled = false, required = false }) {
  return (
    <label className="on-line day-line">
      <span className={words ? "" : "is-empty"}>{words || empty}</span>
      <input type="date" aria-label={label} required={required} disabled={disabled} min={min || undefined} max={max} value={value}
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* Opens natively on touch. */ } }} onChange={(e) => onChange(e.target.value)} />
    </label>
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
  return <textarea ref={area} className="on-line" rows={1} aria-label="Note" maxLength={6000} placeholder="Add a note" value={value} onChange={(e) => onChange(e.target.value)} />;
}

// Who with: people you have been out with before, as words, and room for a name.
export function WithLine({ value, people, onChange }) {
  const [person, setPerson] = useState("");
  const known = people.slice(0, 8);
  const extra = (value || "").split(",").map((s) => s.trim()).filter((n) => n && !known.some((k) => k.toLowerCase() === n.toLowerCase()));
  const add = () => { if (person.trim() && !hasName(value, person)) onChange(toggleName(value, person)); setPerson(""); };
  return (
    <div className="with-line" role="group" aria-label="With">
      <span aria-hidden="true">With</span>
      {[...known, ...extra].map((name) => (
        <button key={name} type="button" className="set" aria-pressed={hasName(value, name)} onClick={() => onChange(toggleName(value, name))}>{name}</button>
      ))}
      <input aria-label="Add a name" placeholder="Add a name" maxLength={60} value={person} onChange={(e) => setPerson(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }} />
    </div>
  );
}

// A place typed by hand: its name, where it is and what kind of place.
export function TypedPlace({ place, onChange }) {
  const line = (key, label, max, rest) => <input className="on-line" aria-label={label} placeholder={label} maxLength={max} value={place[key]} onChange={(e) => onChange({ ...place, [key]: e.target.value })} {...rest} />;
  return (
    <div className="typed-place">
      {line("name", "Name of the place", 180, { required: true, className: "on-line set", ...(place.name ? {} : { "data-autofocus": true }) })}
      {line("address", "Where it is", 600)}
      {line("category", "What kind of place", 100)}
    </div>
  );
}
