import React from "react";

// A question and its answers as chips.
//   options: [{value, label, count?, disabled?}]; value: the chosen one, or an
//   array when several may be
export default function Choice({ label, options, value, onChange }) {
  const several = Array.isArray(value), on = (option) => (several ? value.includes(option.value) : option.value === value);
  return (
    <div className="choice" role="group" aria-label={label}>
      <span className="choice-label" aria-hidden="true">{label}</span>
      <div className="chips">
        {options.map((option) => (
          <button key={String(option.value)} type="button" className="chip" {...(several ? { role: "checkbox", "aria-checked": on(option) } : { "aria-pressed": on(option) })} disabled={option.disabled} onClick={() => onChange(option.value)}>
            {option.label}{option.count != null && <small>{Number(option.count).toLocaleString("en-US")}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}
