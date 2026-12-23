import React from "react";
import Icon from "./Icon.jsx";

// A button that is only an icon; label says what it does.
export default function IconButton({ icon, label, className = "", ...rest }) {
  return <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}><Icon name={icon} size={20} /></button>;
}
