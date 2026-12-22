import React from "react";

// Progress through one album, with a tick at each level.
export default function LevelBar({ standing }) {
  const { done, total, marks } = standing;
  return (
    <div className="level-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={`${done} of ${total} stamps`}>
      <i style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      {marks.map((mark) => <b key={mark} className={done >= mark ? "is-hit" : ""} style={{ left: `${(mark / total) * 100}%` }}><span>{mark}</span></b>)}
    </div>
  );
}
