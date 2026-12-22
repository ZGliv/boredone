import React from "react";

// A word you press, set like the map's own lettering and standing on a
// straight line. side "left" or "right" runs the line in from that edge of
// the screen; without a side the line is only as long as the word.
//   sub: a small second line; over: true when it lies on the map (pale halo)
export default function Word({ side = "", over = false, sub, href, className = "", children, ...rest }) {
  const cls = `word${side ? ` word-${side}` : ""}${over ? " word-over" : ""} ${className}`;
  const body = <span className="word-line"><span className="set">{children}</span>{sub != null && sub !== "" && <small>{sub}</small>}</span>;
  if (href) return <a className={cls} href={href} target="_blank" rel="noreferrer" {...rest}>{body}</a>;
  return <button type="button" className={cls} {...rest}>{body}</button>;
}
