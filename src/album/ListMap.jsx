import React, { useCallback, useMemo } from "react";
import Shape from "../shapes/Shape";
import { fitList } from "./mapView.js";
import PageMap, { useBox } from "./PageMap";

// Where a list of places is: the ones you have been to and saved as their
// outlines, the rest as dots, in one still piece of the map.
//   center: what to show when there are no places
//   pointed: id of the place to draw large and name (a wide screen's hover)
//   children: words that stand over its top left corner
export default function ListMap({ places, states, center, pointed, children }) {
  const [headRef, head] = useBox(), top = head?.h || 0;
  // The places you have been to are always on it, clear of its edges.
  const marked = useMemo(() => places.filter((p) => states.get(p.id)), [places, states]);
  const viewFor = useCallback((box) => {
    const wide = box.h > 500;
    return places.length ? fitList(places, box, { top: wide ? 60 : top, share: wide ? 0.85 : 0.5, near: 13.4, pad: wide ? 56 : 24, keep: marked }) : { center, zoom: 11 };
  }, [places, marked, top, center?.lat, center?.lng]);
  const covered = useCallback((toPixel, box) => {
    const size = box.h > 500 ? 32 : 22;
    const around = (list, n) => list.map((p) => { const at = toPixel(p); return { x: at.x - n / 2, y: at.y - n / 2, w: n, h: n }; });
    return [{ x: 0, y: 0, w: head?.w || 0, h: top }, ...(box.h > 500 || !top ? [] : [{ x: box.w - 84, y: 0, w: 84, h: top }]), ...around(marked, size), ...around(places.filter((p) => !marked.includes(p)), 8)];
  }, [places, marked, head, top]);
  const named = pointed && places.find((p) => p.id === pointed);
  return (
    <div className="map-page-map list-map">
      {(places.length > 0 || center) && (top > 0 || !children) && <PageMap viewFor={viewFor} covered={covered}>
        {(toPixel, box) => {
          const wide = box.h > 500, size = wide ? 32 : 22;
          // Nothing is drawn under the words at the top.
          const drawn = (list) => list.map((p) => ({ p, at: toPixel(p) })).filter(({ at }) => !top || at.y > top + 8 || (at.x > head.w + 12 && (wide || at.x < box.w - 90)));
          return <>
            <svg className="list-dots" aria-hidden="true">{drawn(places.filter((p) => !states.get(p.id))).map(({ p, at }) => <circle key={p.id} cx={at.x} cy={at.y} r={wide ? 5 : 3.6} />)}</svg>
            {drawn(marked).map(({ p, at }) => <span key={p.id} className="list-mark" style={{ left: at.x - size / 2, top: at.y - size / 2 }}><Shape place={p} state={states.get(p.id)} size={size} solid /></span>)}
            {wide && named && (() => {
              const at = toPixel(named);
              return at.x > 0 && at.y > 0 && at.x < box.w && at.y < box.h && <div className="list-pointed" aria-hidden="true">
                <span className="set" style={{ left: Math.max(150, Math.min(box.w - 150, at.x)), top: at.y - 32 }}>{named.name}</span>
                <span className="list-mark" style={{ left: at.x - 32, top: at.y - 32 }}><Shape place={named} state={states.get(named.id)} size={64} /></span>
              </div>;
            })()}
          </>;
        }}
      </PageMap>}
      {children && <div ref={headRef} className="list-head">{children}</div>}
    </div>
  );
}
