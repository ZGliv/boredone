import React, { forwardRef } from "react";

// kind: "main" (green, the one main thing on a screen), "plain" (outlined),
// "text" (words only). With href it is a link that opens in a new tab.
export default forwardRef(function Button({ kind = "main", href, className = "", ...rest }, ref) {
  const cls = `btn btn-${kind} ${className}`;
  if (href) return <a ref={ref} className={cls} href={href} target="_blank" rel="noreferrer" {...rest} />;
  return <button ref={ref} type="button" className={cls} {...rest} />;
});
