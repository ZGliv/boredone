import React from "react";

// One line in a list: an optional lead (a <PlaceThumb>), a name, a detail
// line, and a trailing fact. Becomes a button when given onClick.
export default function Row({ lead, title, detail, trail, onClick, className = "", children, ...rest }) {
  const body = (
    <>
      {lead}
      <span className="row-main">
        <span className="row-title">{title}</span>
        {detail && <span className="row-detail">{detail}</span>}
        {children}
      </span>
      {trail != null && <span className="row-trail">{trail}</span>}
    </>
  );
  if (onClick) return <button type="button" className={`row row-button ${className}`} onClick={onClick} {...rest}>{body}</button>;
  return <div className={`row ${className}`} {...rest}>{body}</div>;
}
