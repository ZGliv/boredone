import React, { useEffect, useRef } from "react";
import { Map as LibreMap, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { worldStyle } from "../worldStyle.js";
import { projector } from "../album/mapView.js";
setWorkerUrl(workerUrl);

// The browser takes a map's drawing context away when a page has many, and
// gives it back later. Until then MapLibre has no style and throws on every
// call; the last picture, or the paper colour, stays meanwhile.
const safely = (work) => { try { work(); } catch { /* Drawn again on the next "style.load". */ } };

// A see-through picture of each rectangle, placed before the map's names:
// MapLibre then drops the names that would touch it.
function clearNames(map, { center, zoom, clear = [] }) {
  const root = map.getContainer(), { toPlace } = projector({ center, zoom }, { w: root.clientWidth, h: root.clientHeight });
  const features = clear.filter((r) => r.w > 0 && r.h > 0).map((r) => {
    const w = Math.ceil(r.w / 8) * 8, h = Math.ceil(r.h / 8) * 8, image = `clear-${w}-${h}`, spot = toPlace(r);
    if (!map.hasImage(image)) map.addImage(image, { width: w, height: h, data: new Uint8Array(w * h * 4) });
    return { type: "Feature", properties: { image }, geometry: { type: "Point", coordinates: [spot.lng, spot.lat] } };
  });
  const data = { type: "FeatureCollection", features };
  if (map.getSource("clear")) map.getSource("clear").setData(data);
  else {
    map.addSource("clear", { type: "geojson", data });
    map.addLayer({ id: "clear", type: "symbol", source: "clear", layout: { "icon-image": ["get", "image"], "icon-anchor": "top-left", "icon-allow-overlap": true } });
  }
}

// A still piece of the app's own map, exactly as the Map page draws it.
//   clear: rectangles {x, y, w, h} in its pixels with something drawn on
//   them, so the map keeps its own names out from under it
export default function MapCrop({ center, zoom, clear, className = "" }) {
  const root = useRef(null), map = useRef(null), now = useRef(null);
  now.current = { center, zoom, clear };
  useEffect(() => {
    let instance;
    try {
      instance = new LibreMap({ container: root.current, style: worldStyle(), center: [center.lng, center.lat], zoom, maxZoom: 21, interactive: false, attributionControl: false, fadeDuration: 0 });
    } catch { return; /* No WebGL: the paper colour behind it stays. */ }
    map.current = instance;
    instance.on("style.load", () => safely(() => clearNames(instance, now.current)));
    const observer = new ResizeObserver(() => safely(() => { instance.resize(); if (instance.isStyleLoaded()) clearNames(instance, now.current); }));
    observer.observe(root.current);
    return () => { observer.disconnect(); safely(() => instance.remove()); map.current = null; };
  }, []);
  const rects = JSON.stringify(clear);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    safely(() => instance.jumpTo({ center: [center.lng, center.lat], zoom }));
    safely(() => { if (instance.getSource("clear")) clearNames(instance, now.current); });
  }, [center.lat, center.lng, zoom, rects]);
  return <div className={`map-crop ${className}`} aria-hidden="true"><div ref={root} /></div>;
}
