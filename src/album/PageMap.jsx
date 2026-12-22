import React, { useEffect, useMemo, useState } from "react";
import MapCrop from "../shapes/MapCrop";
import { projector } from "./mapView.js";

// The size of an element, kept up to date: [ref, {w, h} | null].
export function useBox() {
  const [node, ref] = useState(null), [box, setBox] = useState(null);
  useEffect(() => {
    if (!node) return;
    const measure = () => setBox((was) => (was?.w === node.clientWidth && was.h === node.clientHeight ? was : { w: node.clientWidth, h: node.clientHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [ref, box];
}

// A still piece of the map with things drawn at their true spots.
//   viewFor(box) gives {center, zoom}; keep it stable (useCallback)
//   children(toPixel, box) draws; covered(toPixel, box) lists the rectangles
//   it draws on, so the map leaves its own names out from under them
export default function PageMap({ viewFor, covered, className = "", children }) {
  const [ref, box] = useBox();
  const view = useMemo(() => (box?.w && box.h ? viewFor(box) : null), [box, viewFor]);
  const at = useMemo(() => view && projector(view, box), [view, box]);
  const clear = useMemo(() => (at && covered ? covered(at.toPixel, box) : []), [at, covered]);
  return (
    <div ref={ref} className={`page-map ${className}`}>
      {view && <><MapCrop center={view.center} zoom={view.zoom} clear={clear} />{children?.(at.toPixel, box)}</>}
    </div>
  );
}
