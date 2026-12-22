import React, { useId } from "react";

// A question answered on one line, "Kind: anything". Pressing it stands the
// answers under it, one to a line.
//   options: [{value, label, count?, disabled?}]; value: the chosen one, or an
//   array when several may be; answer: what the line says, when not the label
//   open, onOpen(open): whether the answers show
export default function Choice({ label, options, value, onChange, answer, open, onOpen }) {
  const id = useId(), several = Array.isArray(value), on = (option) => (several ? value.includes(option.value) : option.value === value);
  return (
    <div className="choice">
      <button type="button" className="choice-line" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => onOpen(!open)}>
        <span>{label}:</span><span className="set">{answer ?? options.find(on)?.label}</span>
      </button>
      {open && (
        <ul id={id} className="choice-answers" role={several ? "group" : "radiogroup"} aria-label={label}>
          {options.map((option) => (
            <li key={String(option.value)} role="presentation">
              <button type="button" role={several ? "checkbox" : "radio"} aria-checked={on(option)} disabled={option.disabled} onClick={() => onChange(option.value)}>
                <span className="set">{option.label}</span>{option.count != null && <small>{Number(option.count).toLocaleString("en-US")}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
