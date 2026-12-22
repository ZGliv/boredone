import React, { forwardRef } from "react";

// A slab across the full width: the one main thing on a screen. ink: for the
// one that writes down what you typed. Every lesser thing is a <Word>.
export default forwardRef(function Button({ ink = false, className = "", ...rest }, ref) {
  return <button ref={ref} type="button" className={`btn${ink ? " btn-ink" : ""} ${className}`} {...rest} />;
});
