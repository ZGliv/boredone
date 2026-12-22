import React, { useEffect, useRef, useState } from "react";
import { Map as LibreMap, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { worldStyle, MAP_COLORS, LABEL_FONT, DISTRICT_FONT } from "../worldStyle.js";
import { loadRemotePhoto } from "./remotePhotos.js";
import { drawBadge, drawLabel, drawPhotoPin } from "./badges.js";
import { distanceKm, flightMs, flightTiles, tilesBetween } from "./flight.js";
import { DISTRICT_BANDS, districtFeatures, parseLabelName, photoCell, placeFeatures } from "./markers.js";
import "./worldMap.css";
setWorkerUrl(workerUrl);

// The city as markers drawn by the GPU so a 5,000-place pack stays smooth.
// Far out, a place with a photo (place.mapPhoto) is a small photo card with a
// pointer: cream frame, gold when done, blue when on your pile; the rest are
// round kind badges, coloured the same way. Close in (street zoom; yours a
// zoom sooner) every place becomes a name pill, kind icon and short name, with
// its photo card above the pill when it has one. The markers that matter most
// win collisions (markers.js: done, saved, photo, the rest); losers stay as
// small dots. Badges paint at once; photos replace them when the one photo
// atlas has decoded (the service worker precaches it). Opens with nothing
// selected; no zoom buttons, no info icon (credits live in Settings).
//   places:     the city's places (useApp().places); [] while a city loads
//   states:     Map id -> "done" | "saved" | "planned"
//   cityId:     a new id flies the camera to `center`
//   center:     {lat, lng} to look at in that city; zoom: how close
//   selectedId: highlighted place id, or null
//   onSelect:   (place | null) => void; null when the map itself is tapped
//   here:       {lat, lng} of the person, or null; drawn as a small ink dot
//   focus:      {lat, lng, key} to bring into view (between `padTop` and `padBottom` px)
//   warmTo:     [{lat, lng}] cities the camera may fly to next (the city sheet
//               is open); their widest tiles are fetched ahead, the rest when
//               the flight starts, so it never crosses an empty map
const CITY_ZOOM = 13.2;
const MIN_ZOOM = 9;
const DOT = "#877f61";
const tone = (done, saved, none) => ["match", ["get", "tone"], "done", done, "saved", saved, none];
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const PIXEL_RATIO = () => Math.max(2, Math.ceil(devicePixelRatio || 1));
const hasAtlasPhoto = [">=", ["get", "photo"], 0];
const hasRemotePhoto = ["!=", ["get", "remote"], ""];
const withPhoto = ["any",hasAtlasPhoto,hasRemotePhoto];
const badgeImage = (kind) => ["concat", `${kind}:`, ["get", "icon"], ":", ["get", "tone"]];
const photoImage = (kind) => ["concat", `${kind}:`, ["to-string", ["get", "photo"]], ":", ["get", "tone"]];
// Far out: photo cards once the atlas is ready, kind badges until then (and
// for places without one).
const farImage = (ready) => ["case",hasRemotePhoto,
  ["coalesce",["image",["concat","remote:",["get","remote"],":",["get","tone"]]],["image",badgeImage("badge")]],
  ready ? ["case",hasAtlasPhoto,photoImage("photo"),badgeImage("badge")] : badgeImage("badge")];
// Close in: a name pill, under the place's photo card when its photo is ready.
const labelImage = (selected = false) => {
  const named = (kind) => ["image", ["concat", `${selected ? "s" : ""}${kind}:`, ["get", "id"], ":", ["get", "tone"]]];
  return ["case", withPhoto, ["coalesce", named("plabel"), named("label")], named("label")];
};
// Layout zoom steps fall on whole zooms (symbols are laid out per tile).
// Yours (rank < 2: done, saved) get their pill a zoom before the rest.
const LABEL_ZOOM = 15;
const byZoom = (far, near) => ["step", ["zoom"], far, LABEL_ZOOM - 1, ["case", ["<", ["get", "rank"], 2], near, far], LABEL_ZOOM, near];
const iconImage = (ready) => byZoom(farImage(ready), labelImage());
const iconAnchor = byZoom(["case", withPhoto, "bottom", "center"], "bottom");

// An opacity that drops to 0 for a feature marked as cut off by the screen edge.
const unlessEdge = (opacity) => ["case", ["boolean", ["feature-state", "edge"], false], 0, opacity];
const PIN_LAYERS = [["places-badges", ["==", ["get", "tone"], "none"]], ["places-mine", ["!=", ["get", "tone"], "none"]]];
// A layer of photo cards, kind badges and name pills; "places-mine" holds
// done and saved. Far out, photo cards may overlap each other a little
// (negative collision padding), so more of the city's photos show without
// piling into a blob; plain badges keep more room, so the photos lead. Pills
// keep a little room. Collision is shared across both pin layers.
function pinLayer(id, filter, ready) {
  const mine = id === "places-mine";
  return { id, type: "symbol", source: "places", minzoom: 10, filter, layout: {
    "icon-image": iconImage(ready),
    "icon-anchor": iconAnchor,
    "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.6, 12.5, 0.84, LABEL_ZOOM - 1, 1],
    "icon-padding": ["interpolate", ["linear"], ["zoom"], 11, ["case", withPhoto, -6, 12], 13.5, ["case", withPhoto, -4, 8], LABEL_ZOOM - 1, 2],
    // Yours always show, even touching each other, done drawn over saved;
    // the rest give way by rank (markers.js).
    ...(mine ? { "icon-allow-overlap": true, "symbol-sort-key": ["-", 0, ["get", "rank"]] } : { "symbol-sort-key": ["get", "rank"] }),
  } };
}

// One decode per atlas URL for the session; the map may remount.
const atlases = new Map();
function loadAtlas(url) {
  if (!atlases.has(url)) {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    const job = image.decode().then(() => image);
    job.catch(() => atlases.delete(url));
    atlases.set(url, job);
  }
  return atlases.get(url);
}

const hereData = (here) => ({ type: "FeatureCollection", features: here ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [here.lng, here.lat] } }] : [] });

export default function WorldMap({ places, states, loading = false, cityId = "", center, zoom = CITY_ZOOM, selectedId = null, onSelect, onViewport, here = null, focus = null, warmTo = null, padTop = 72, padBottom = 0, className = "" }) {
  const root = useRef(null), map = useRef(null), byId = useRef(new Map()), select = useRef(onSelect);
  const [status, setStatus] = useState("loading"), [attempt, setAttempt] = useState(0);
  const hereRef = useRef(here), viewportRef=useRef(onViewport);
  const remotePhotos=useRef(new Map()), pendingPhotos=useRef(new Map());
  viewportRef.current=onViewport;
  // What the map shows: the current city's places, plus the last city's while
  // the camera is still flying away from it.
  const shown = useRef({ cityId, places: [], states: new Map(), leaving: null });
  const flight = useRef(null), cameraCity = useRef(cityId), warmed = useRef(new Set());
  const warmQueue = useRef([]), warmWorkers = useRef(0);
  // The decoded photo atlas: {url, image, columns, rows}; image is null until ready.
  const atlas = useRef(null);
  hereRef.current = here;
  select.current = onSelect;

  function paint() {
    const instance = map.current, source = instance?.getSource("places");
    if (!source) return;
    const { places: now, states: marks, leaving } = shown.current;
    const all = leaving ? [...leaving.places, ...now] : now;
    byId.current = new Map(all.map((place) => [place.id, place]));
    remotePhotos.current=new Map(all.filter(place=>place.mapPhoto?.remoteKey).map(place=>[place.mapPhoto.remoteKey,place.mapPhoto]));
    const features = placeFeatures(now, marks);
    if (leaving) features.features.unshift(...placeFeatures(leaving.places, leaving.states).features);
    source.setData(features);
    instance.getSource("districts")?.setData(districtFeatures(now));
    const sheet = all.find((place) => place.mapPhoto?.atlas)?.mapPhoto;
    if (sheet) showAtlas(sheet);
  }

  // Decode the atlas off the main path; badges stand in until it is ready.
  function showAtlas({ atlas: url, columns, rows }) {
    if (atlas.current?.url === url) return;
    atlas.current = { url, columns, rows, image: null };
    loadAtlas(url).then((image) => {
      if (atlas.current?.url !== url) return;
      atlas.current = { ...atlas.current, image };
      const instance = map.current;
      if (!instance?.getLayer("places-badges")) return;
      // Re-asking for the images draws the photo cards and the photo pills.
      for (const [id] of PIN_LAYERS) instance.setLayoutProperty(id, "icon-image", iconImage(true));
      instance.setLayoutProperty("places-pick", "icon-image", labelImage(true));
    }, () => { /* No photos: the kind badges stay, which is a complete map. */ });
  }

  // Fetch tiles into the HTTP cache (OpenFreeMap tiles are immutable), so
  // MapLibre's own requests for them later return at once.
  function warm(tiles) {
    const template = map.current?.getSource("world")?.tiles?.[0];
    if (!template || !navigator.onLine) return;
    const pending = [];
    for (const { z, x, y } of tiles.slice(0, 48)) {
      const url = template.replace("{z}", z).replace("{x}", x).replace("{y}", y);
      if (warmed.current.has(url)) continue;
      warmed.current.add(url);
      pending.push(url);
    }
    // Four workers keep optional map warming from flooding the network.
    warmQueue.current.push(...pending);
    while (warmWorkers.current < 4 && warmQueue.current.length) {
      warmWorkers.current++;
      (async () => {
        try {
          while (warmQueue.current.length && map.current) {
            const url = warmQueue.current.shift();
            await fetch(url, { cache: "force-cache" }).then(response => {
              if (!response.ok) throw new Error("Tile unavailable");
              return response.arrayBuffer();
            }).catch(() => warmed.current.delete(url));
          }
        } finally { warmWorkers.current--; }
      })();
    }
  }

  useEffect(() => {
    if (!navigator.onLine) { setStatus("error"); return; }
    let instance, timer;
    try {
      instance = new LibreMap({ container: root.current, style: worldStyle(), center: [center.lng, center.lat], zoom, minZoom: MIN_ZOOM, maxZoom: 18.5, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 160 });
    } catch { setStatus("error"); return; }
    map.current = instance;
    pendingPhotos.current.clear();
    if (document.fonts?.load) document.fonts.load(`600 12px "${LABEL_FONT[0]}"`).catch(() => {});
    cameraCity.current = cityId;
    instance.touchZoomRotate.disableRotation();
    timer = setTimeout(() => setStatus((s) => (s === "ready" ? s : "error")), 18000);
    instance.on("sourcedata", (event) => { if (event.sourceId === "world" && event.tile) { clearTimeout(timer); setStatus("ready"); } });
    // Marker images are drawn the first time a layer asks for one.
    const add = (name, drawn) => { if (drawn && !instance.hasImage(name)) instance.addImage(name, drawn.image, { pixelRatio: drawn.pixelRatio }); };
    // A place's own photo (not in the atlas): fetched once, then its card and
    // any photo pills already asked for are drawn. Until then the badge or the
    // plain pill stands in.
    const remotePhoto = (key, wanted) => {
      const photo = remotePhotos.current.get(key);
      if (!photo) return;
      const asked = pendingPhotos.current.get(key);
      if (asked) { if (wanted) asked.add(wanted); return; }
      pendingPhotos.current.set(key, new Set(wanted ? [wanted] : []));
      loadRemotePhoto(photo.card).then((image) => {
        if (map.current !== instance) return;
        const ratio = PIXEL_RATIO();
        for (const tone of ["none", "saved", "done"]) add(`remote:${key}:${tone}`, drawPhotoPin(`photo:0:${tone}`, ratio, { image, crop: true }));
        for (const name of pendingPhotos.current.get(key) || []) {
          const spec = parseLabelName(name);
          add(name, drawLabel(name, ratio, byId.current.get(spec.id), { image, crop: true }));
        }
      }, () => { /* Leave the badge and plain pill if this photograph cannot load. */ });
    };
    instance.setMissingStyleImageResolver((id) => {
      if (instance.hasImage(id)) return;
      const ratio = PIXEL_RATIO();
      const remote = /^remote:([a-z0-9]+):(done|saved|none)$/.exec(id);
      if (remote) { remotePhoto(remote[1]); return; }
      const label = parseLabelName(id);
      if (label) {
        const place = byId.current.get(label.id);
        if (!place) return;
        if (!label.photo) { add(id, drawLabel(id, ratio, place)); return; }
        const cell = photoCell(place);
        if (cell >= 0 && atlas.current?.image) add(id, drawLabel(id, ratio, place, { image: atlas.current.image, cell, columns: atlas.current.columns, rows: atlas.current.rows }));
        else if (place.mapPhoto?.remoteKey) remotePhoto(place.mapPhoto.remoteKey, id);
        return;
      }
      add(id, drawBadge(id, ratio) || drawPhotoPin(id, ratio, atlas.current));
    });
    const reportViewport=()=>{
      const center=instance.getCenter(),b=instance.getBounds();
      viewportRef.current?.({lat:center.lat,lng:center.lng,zoom:instance.getZoom(),bounds:{west:b.getWest(),south:b.getSouth(),east:b.getEast(),north:b.getNorth()}});
    };
    instance.on("moveend",reportViewport);
    instance.on("load", () => {
      reportViewport();
      instance.addSource("places", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "id" });
      // Every place as a quiet dot; a badge, where one fits, sits on top.
      instance.addLayer({ id: "places-dots", type: "circle", source: "places", paint: {
        "circle-color": tone("#205540", "#b8542c", DOT),
        "circle-opacity": tone(0.95, 0.95, 0.42),
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 0.7, 10, 1.3, 13, 2, 16, 2.6],
      } });
      const ready = !!atlas.current?.image;
      // Two pin layers: yours (done, saved) above the rest, so where pins
      // touch, yours is drawn on top and is placed first.
      for (const [id, filter] of PIN_LAYERS) instance.addLayer(pinLayer(id, filter, ready));
      // District names from the places' own neighbourhoods. They sit between
      // your pins and the rest: yours always show, names come next and the
      // other pins make room for them; markers.js spaces the names by zoom.
      instance.addSource("districts", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "name" });
      for (const band of DISTRICT_BANDS) instance.addLayer({ id: `districts-${band}`, type: "symbol", source: "districts", minzoom: band - 0.4, maxzoom: 15.8, filter: ["==", ["get", "band"], band], layout: {
        "text-field": ["get", "name"], "text-font": DISTRICT_FONT, "text-transform": "uppercase", "text-letter-spacing": 0.12,
        "text-size": ["interpolate", ["linear"], ["zoom"], 12, 13, 15, 17], "text-max-width": 7, "text-line-height": 1,
        "text-padding": 4,
      }, paint: { "text-color": MAP_COLORS.label, "text-opacity": ["interpolate", ["linear"], ["zoom"], band - 0.4, 0, band, unlessEdge(0.7), 15.4, unlessEdge(0.7), 15.8, 0], "text-halo-color": MAP_COLORS.night, "text-halo-width": 1.6 } }, "places-mine");
      instance.addSource("here", { type: "geojson", data: hereData(hereRef.current) });
      instance.addLayer({ id: "here-halo", type: "circle", source: "here", paint: { "circle-color": "#205540", "circle-opacity": 0.14, "circle-radius": 16 } });
      instance.addLayer({ id: "here-dot", type: "circle", source: "here", paint: { "circle-color": "#205540", "circle-radius": 5, "circle-stroke-color": MAP_COLORS.night, "circle-stroke-width": 2 } });
      // The selected place: its larger pill (and photo card), at any zoom,
      // always drawn, pushing neighbouring markers out of its way.
      instance.addLayer({ id: "places-pick", type: "symbol", source: "places", filter: ["==", ["get", "id"], ""], layout: {
        "icon-image": labelImage(true),
        "icon-anchor": "bottom",
        "icon-allow-overlap": true,
      } });
      paint();
      instance.fire("boredone:places");
    });
    instance.on("click", (event) => {
      if (!instance.getLayer("places-badges")) return;
      const pins = ["places-pick", "places-mine", "places-badges"];
      // The marker under the finger, topmost first; else the nearest one
      // (its tap area is larger than it is), else the nearest dot.
      const box = (r) => [[event.point.x - r, event.point.y - r], [event.point.x + r, event.point.y + r]];
      const under = instance.queryRenderedFeatures(box(1), { layers: pins }).map((f) => byId.current.get(f.properties.id)).find(Boolean);
      const hit = (layers, r) => instance.queryRenderedFeatures(box(r), { layers })
        .map((f) => byId.current.get(f.properties.id)).filter(Boolean)
        .sort((a, b) => dist(instance, event.point, a) - dist(instance, event.point, b))[0];
      select.current?.(under || hit(pins, 22) || hit(["places-dots"], 12) || null);
    });
    for (const layer of ["places-badges", "places-mine", "places-pick"]) {
      instance.on("mousemove", layer, () => { instance.getCanvas().style.cursor = "pointer"; });
      instance.on("mouseleave", layer, () => { instance.getCanvas().style.cursor = ""; });
    }
    // A district name at the screen edge would be cut off, so it is hidden
    // until the map moves it inward. MapLibre's placement does not know the
    // screen edge, hence this pass after each render settles, by an estimate
    // of each name's width (caps, wrapped at about 12 letters).
    let cutDistricts = new Set();
    instance.on("idle", () => {
      if (!instance.getLayer("places-badges")) return;
      const width = instance.getContainer().clientWidth, size = 13 + (Math.min(Math.max(instance.getZoom(), 12), 15) - 12) * (4 / 3);
      const cut = new Set();
      for (const f of instance.querySourceFeatures("districts")) {
        const [lng, lat] = f.geometry.coordinates, half = (Math.min(f.properties.name.length, 12) * size * 0.62) / 2;
        const { x } = instance.project([lng, lat]);
        if (x - half < 4 || x + half > width - 4) cut.add(f.properties.name);
      }
      for (const name of cutDistricts) if (!cut.has(name)) instance.setFeatureState({ source: "districts", id: name }, { edge: false });
      for (const name of cut) if (!cutDistricts.has(name)) instance.setFeatureState({ source: "districts", id: name }, { edge: true });
      cutDistricts = cut;
    });
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(root.current);
    return () => { clearTimeout(timer); observer.disconnect(); instance.remove(); map.current = null; };
  }, [attempt]);

  // New places replace the shown ones. While a city loads (places is []) the
  // last city stays on the map; while the camera flies away from it, both do.
  useEffect(() => {
    const current = shown.current;
    // An explicit metadata retry publishes a new places list. Permit failed
    // image downloads to retry then, never in an automatic render loop.
    if(current.places!==places)pendingPhotos.current.clear();
    if (loading && !places.length && current.places.length) return;
    if (current.cityId !== cityId && current.places.length && flight.current) {
      shown.current = { cityId, places, states, leaving: { places: current.places, states: current.states } };
    } else {
      shown.current = { cityId, places, states, leaving: current.cityId === cityId ? current.leaving : null };
    }
    const instance = map.current;
    if (instance?.getSource("places")) paint();
  }, [places, states, cityId, loading]);

  // A new city: fly out of the old one and into it (or jump, for reduced motion).
  useEffect(() => {
    const instance = map.current;
    if (!instance || !center) return;
    const from = cameraCity.current;
    cameraCity.current = cityId;
    const to = [center.lng, center.lat];
    if (from === cityId) {
      // The same city with a better view of it (its list just loaded). A
      // flight already under way is sent on to the new spot.
      if (flight.current) { instance.stop(); instance.easeTo({ center: to, zoom, duration: 500 }); }
      else instance.jumpTo({ center: to, zoom });
      return;
    }
    instance.stop();
    const land = () => {
      flight.current = null;
      instance.setMinZoom(MIN_ZOOM);
      if (shown.current.leaving) { shown.current = { ...shown.current, leaving: null }; paint(); }
    };
    if (reducedMotion()) { instance.jumpTo({ center: to, zoom }); land(); return; }
    const here = instance.getCenter(), km = distanceKm(here, center);
    warm(flightTiles(here, center));
    const token = {};
    flight.current = token;
    instance.setMinZoom(3);
    instance.flyTo({ center: to, zoom, curve: 1.5, duration: flightMs(km), essential: true });
    instance.once("moveend", () => { if (flight.current === token) land(); });
  }, [cityId, center?.lat, center?.lng, zoom]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !warmTo?.length) return;
    const here = instance.getCenter();
    warm(warmTo.filter(to => distanceKm(here, to) < 1000).flatMap((to) => tilesBetween(here, to, [5, 6])));
  }, [warmTo]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    // The selected place leaves the badge layer so its label is not drawn twice.
    const apply = () => {
      if (!instance.getLayer("places-pick")) return;
      instance.setFilter("places-pick", ["==", ["get", "id"], selectedId || ""]);
      for (const [id, filter] of PIN_LAYERS) instance.setFilter(id, selectedId ? ["all", filter, ["!=", ["get", "id"], selectedId]] : filter);
    };
    if (instance.getLayer("places-pick")) apply(); else instance.once("boredone:places", apply);
  }, [selectedId]);

  useEffect(() => {
    map.current?.getSource("here")?.setData(hereData(here));
  }, [here?.lat, here?.lng]);
  useEffect(() => {
    const instance = map.current;
    if (!instance || !focus || flight.current) return;
    const box = instance.getContainer().getBoundingClientRect();
    const p = instance.project([focus.lng, focus.lat]);
    const bottom = box.height - padBottom - 24;
    if (p.x > 24 && p.x < box.width - 24 && p.y > padTop && p.y < bottom) return;
    instance.easeTo({ center: [focus.lng, focus.lat], padding: { top: padTop, bottom: padBottom, left: 0, right: 0 }, duration: reducedMotion() ? 0 : 450 });
  }, [focus?.key]);

  return (
    <div className={`world-map ${className}`}>
      <div ref={root} className="world-map-canvas" role="region" aria-label={`Map, ${places.length.toLocaleString()} places`} />
      {status === "error" && (
        <div className="world-map-offline" role="status">
          <span>Map offline</span>
          <button type="button" onClick={() => { setStatus("loading"); setAttempt((n) => n + 1); }}>Retry</button>
        </div>
      )}
    </div>
  );
}
function dist(instance, point, place) {
  const p = instance.project([place.lng, place.lat]);
  return (p.x - point.x) ** 2 + (p.y - point.y) ** 2;
}
