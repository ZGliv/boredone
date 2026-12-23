import React from "react";

// options: [{value, label}]. One of them is on: equal parts of one bar, or
// with tabs, names over a line.
export default function SegmentedControl({ options, value, onChange, label, tabs = false, className = "" }) {
  return (
    <div className={`${tabs ? "tabs" : "segmented"} ${className}`} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </div>
  );
}
