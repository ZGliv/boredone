import React, { useEffect, useRef, useState } from "react";
import { Map as LibreMap, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { worldStyle, MAP_COLORS, MAP_FONT, MAP_FONT_BOLD } from "../worldStyle.js";
import { loadRemotePhoto } from "./remotePhotos.js";
import { drawBadge, drawPhotoPin } from "./badges.js";
import { distanceKm, flightMs, flightTiles, tilesBetween } from "./flight.js";
import { DISTRICT_BANDS, districtFeatures, placeFeatures, withReadyPhotos } from "./markers.js";
import "./worldMap.css";
setWorkerUrl(workerUrl);

// The city's places as round pins drawn by the GPU, so a 5,000-place pack stays
// smooth: a place with a photo (place.mapPhoto) shows it, the rest show their
// kind; green when done, rust when saved (badges.js). A short list shows every
// pin, overlapping where the city is dense; among thousands the ones that
// matter most win (markers.js) and the losers stay as small dots. Close in,
// names stand under the pins. Icons paint at once and photos replace them as
// they arrive. Opens with nothing selected.
//   places:     the city's places (useApp().places); [] while a city loads
//   front:      Set of ids whose pins always show; the rest are dots until
//               you zoom in. Without it every place is treated alike
//   states:     Map id -> "done" | "saved" | "planned"
//   cityId:     a new id flies the camera to `center`
//   center:     {lat, lng} to look at in that city; zoom: how close
//   selectedIds: the places drawn large and named: one, tonight's three or none
//   alone:      only those are pins, all the others are dots
//   onSelect:   (place | null) => void; null when the map itself is tapped
//   here:       {lat, lng} of the person, or null; drawn as a small blue dot
//   focus:      {lat, lng, key} to bring into view (clear of the pad* px at each edge),
//               or {points, key} to show all of. With back: true the map glides
//               back to where it was once focus goes, unless it was moved by hand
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
// A place's photo once it is there (layPins), its kind's icon until then. kinds: the
// image name's first word for [an icon, an atlas photo, its own photo].
const pinImage = (ready, [badge, photo, remote] = ["badge", "photo", "remote"]) => ["case", hasRemotePhoto,
  ["concat", `${remote}:`, ["get", "remote"], ":", ["get", "tone"]],
  ready ? ["case", hasAtlasPhoto, ["concat", `${photo}:`, ["to-string", ["get", "photo"]], ":", ["get", "tone"]], badgeImage(badge)] : badgeImage(badge)];
const PICKED = ["pick", "pickphoto", "pickremote"];
// Up to this many places every pin shows; past it they make room for each other.
const ALL_SHOWN = 120;
const MOST_PHOTOS = 200; // photos fetched for one view of the map
// Yours are named a zoom before the rest.
const NAME_ZOOM = 15;
const pinName = ["step", ["zoom"], "", NAME_ZOOM - 1, ["case", ["<", ["get", "rank"], 2], ["get", "name"], ""], NAME_ZOOM, ["get", "name"]];
const nameText = (size, offset, font = MAP_FONT) => ({ "text-font": font, "text-size": size, "text-anchor": "top", "text-offset": [0, offset], "text-max-width": 9, "text-line-height": 1.1, "text-padding": 3 });
const namePaint = { "text-color": "#17382b", "text-halo-color": MAP_COLORS.land, "text-halo-width": 1.8 };

// Where a selected place's name may stand, first choice first: below its pin,
// to the right of it, to the left, above. cut: sides it may not take.
const NAME_AT = { top: [0, 2.2], left: [2.2, 0], right: [-2.2, 0], bottom: [0, -2.2] };
const nameSides = (...cut) => Object.entries(NAME_AT).filter(([side]) => !cut.includes(side)).flat();

// An opacity that drops to 0 for a feature marked as cut off by the screen edge.
const unlessEdge = (opacity) => ["case", ["boolean", ["feature-state", "edge"], false], 0, opacity];
const UP_FRONT = ["any", ["!=", ["get", "tone"], "none"], ["==", ["get", "front"], 1]];
const PIN_LAYERS = [["places-badges", ["!", UP_FRONT]], ["places-mine", UP_FRONT]];
// "places-mine" holds done, saved and the list, over the rest. With a list the
// rest stay dots until you are close.
const REST_ZOOM = 14.2;
function pinLayer(id, filter, ready, all) {
  const always = all || id === "places-mine";
  return { id, type: "symbol", source: "places", minzoom: 9, filter, layout: {
    "icon-image": pinImage(ready),
    "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.72, 11.5, 0.92, 13, 1.04],
    // Crowded maps let photos touch a little and give plain pins more room.
    "icon-padding": ["interpolate", ["linear"], ["zoom"], 11, ["case", withPhoto, -8, 8], 14, ["case", withPhoto, -6, 2]],
    "icon-allow-overlap": always,
    // Where all show, the ones that matter most are drawn last, on top.
    "symbol-sort-key": always ? ["-", 0, ["get", "rank"]] : ["get", "rank"],
    "text-field": pinName, ...nameText(11.5, 1.7), "text-optional": true,
  }, paint: namePaint };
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

export default function WorldMap({ places, states, front = null, loading = false, cityId = "", center, zoom = CITY_ZOOM, selectedIds = [], alone = false, onSelect, onViewport, here = null, focus = null, warmTo = null, padTop = 72, padBottom = 0, padLeft = 0, className = "" }) {
  const root = useRef(null), map = useRef(null), byId = useRef(new Map()), select = useRef(onSelect);
  const [status, setStatus] = useState("loading"), [attempt, setAttempt] = useState(0);
  const hereRef = useRef(here), viewportRef=useRef(onViewport);
  const remotePhotos=useRef(new Map()), pendingPhotos=useRef(new Map());
  // Set by the map: fetches a place's own photo. And what the pins show now.
  const wantPhoto = useRef(null), drawnPlaces = useRef(null), picked = useRef(selectedIds);
  picked.current = selectedIds;
  viewportRef.current=onViewport;
  // What the map shows: the current city's places, plus the last city's while
  // the camera is still flying away from it.
  const shown = useRef({ cityId, places: [], states: new Map(), front: null, leaving: null });
  const flight = useRef(null), cameraCity = useRef(cityId), warmed = useRef(new Set());
  const warmQueue = useRef([]), warmWorkers = useRef(0);
  const allShown = useRef(true);
  // The view of several at once: its edges (px), and where a longitude stands.
  const across = useRef(null);
  // The view to go back to: undefined when there is none to keep, null once
  // the map has been moved by hand.
  const before = useRef(undefined);
  // Where the camera is on its way to in a new city; null once it is there.
  const heading = useRef(null);
  // The decoded photo atlas: {url, image, columns, rows}; image is null until ready.
  const atlas = useRef(null);
  hereRef.current = here;
  select.current = onSelect;

  function paint() {
    const instance = map.current, source = instance?.getSource("places");
    if (!source) return;
    const { places: now, states: marks, front: ahead, leaving } = shown.current;
    const all = leaving ? [...leaving.places, ...now] : now;
    byId.current = new Map(all.map((place) => [place.id, place]));
    remotePhotos.current=new Map(all.filter(place=>place.mapPhoto?.remoteKey).map(place=>[place.mapPhoto.remoteKey,place.mapPhoto]));
    const features = placeFeatures(now, marks, ahead);
    if (leaving) features.features.unshift(...placeFeatures(leaving.places, leaving.states, leaving.front).features);
    drawnPlaces.current = features;
    layPins();
    askPhotos();
    instance.setLayerZoomRange("places-badges", ahead ? REST_ZOOM : MIN_ZOOM, 24);
    const every = !ahead && features.features.length <= ALL_SHOWN;
    if (every !== allShown.current) {
      allShown.current = every;
      const { layout } = pinLayer(...PIN_LAYERS[0], false, every);
      for (const key of ["icon-allow-overlap", "symbol-sort-key"]) instance.setLayoutProperty("places-badges", key, layout[key]);
    }
    instance.getSource("districts")?.setData(districtFeatures(now));
    const sheet = all.find((place) => place.mapPhoto?.atlas)?.mapPhoto;
    if (sheet) showAtlas(sheet);
  }

  // A place's own photo is on its pin once it is here, its kind's icon until then.
  function layPins() {
    const instance = map.current;
    instance.getSource("places")?.setData(withReadyPhotos(drawnPlaces.current, (key) => instance.hasImage(`remote:${key}:none`)));
  }

  // Of several, a name may go beside its pin only where the view has room for
  // it, or the edge would cut it.
  function nameSeveral() {
    const instance = map.current, view = across.current, several = picked.current.map((id) => byId.current.get(id)).filter(Boolean);
    if (!instance?.getLayer("places-pick-names")) return;
    const row = (place) => {
      const x = view.at(place.lng), wide = 30 + Math.min(120, place.name.length * 8);
      return [["==", ["get", "id"], place.id], ["literal", nameSides(x - wide < view.left && "right", x + wide > view.right && "left")]];
    };
    instance.setLayoutProperty("places-pick-names", "text-variable-anchor-offset", view && several.length > 1 ? ["case", ...several.flatMap(row), ["literal", nameSides()]] : nameSides());
  }

  // Photos for the pins in view. A dot needs none: over a list the rest wait
  // until you are close enough for them to be pins.
  function askPhotos() {
    const instance = map.current, { places: now, states: marks, front: ahead } = shown.current;
    if (!instance || !wantPhoto.current) return;
    const bounds = instance.getBounds(), pins = !ahead || instance.getZoom() >= REST_ZOOM;
    const own = now.filter((place) => place.mapPhoto?.remoteKey), seen = (place) => (pins || ahead.has(place.id) || marks.get(place.id)) && bounds.contains([place.lng, place.lat]);
    for (const place of [...own.filter((p) => picked.current.includes(p.id)), ...own.filter(seen).slice(0, MOST_PHOTOS)]) wantPhoto.current(place.mapPhoto.remoteKey);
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
      for (const [id] of PIN_LAYERS) instance.setLayoutProperty(id, "icon-image", pinImage(true));
      instance.setLayoutProperty("places-pick", "icon-image", pinImage(true, PICKED));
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
    cameraCity.current = cityId;
    instance.touchZoomRotate.disableRotation();
    timer = setTimeout(() => setStatus((s) => (s === "ready" ? s : "error")), 18000);
    instance.on("sourcedata", (event) => { if (event.sourceId === "world" && event.tile) { clearTimeout(timer); setStatus("ready"); } });
    // Marker images are drawn the first time a layer asks for one.
    const add = (name, drawn) => { if (drawn && !instance.hasImage(name)) instance.addImage(name, drawn.image, { pixelRatio: drawn.pixelRatio }); };
    // A place's own photo (not in the atlas): fetched once, then its pins are
    // drawn. The map does not look for the photo by itself, so the pins are
    // laid out anew as photos arrive.
    let relay = 0;
    const redraw = () => { relay ||= setTimeout(() => { relay = 0; if (map.current === instance && drawnPlaces.current) layPins(); }, 250); };
    wantPhoto.current = (key) => {
      const photo = remotePhotos.current.get(key);
      if (!photo || pendingPhotos.current.has(key) || instance.hasImage(`remote:${key}:none`)) return;
      pendingPhotos.current.set(key, true);
      loadRemotePhoto(photo.pin || photo.card).then((image) => {
        if (map.current !== instance) return;
        const ratio = PIXEL_RATIO();
        for (const tone of ["none", "saved", "done"]) {
          add(`remote:${key}:${tone}`, drawPhotoPin(`photo:0:${tone}`, ratio, { image, crop: true }));
          add(`pickremote:${key}:${tone}`, drawPhotoPin(`pickphoto:0:${tone}`, ratio, { image, crop: true }));
        }
        redraw();
      }, () => { /* The icon stays if this photograph cannot load. */ });
    };
    instance.setMissingStyleImageResolver((id) => {
      if (instance.hasImage(id)) return;
      const ratio = PIXEL_RATIO();
      add(id, drawBadge(id, ratio) || drawPhotoPin(id, ratio, atlas.current));
    });
    const reportViewport=()=>{
      const center=instance.getCenter(),b=instance.getBounds();
      viewportRef.current?.({lat:center.lat,lng:center.lng,zoom:instance.getZoom(),bounds:{west:b.getWest(),south:b.getSouth(),east:b.getEast(),north:b.getNorth()}});
    };
    const byHand=()=>{if(before.current)before.current=null;};
    instance.on("movestart",(event)=>{if(event.originalEvent)byHand();});
    // A single step of the wheel moves the map without saying it was one.
    instance.on("wheel",byHand);
    instance.on("moveend",reportViewport);
    instance.on("moveend",()=>askPhotos());
    // Once the style is in: "load" waits for every tile in view, and the places
    // need none of them. It comes again if the map has to start over.
    instance.on("style.load", () => {
      if (instance.getSource("places")) return;
      reportViewport();
      instance.addSource("places", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "id" });
      // Every place as a quiet dot; a badge, where one fits, sits on top.
      instance.addLayer({ id: "places-dots", type: "circle", source: "places", paint: {
        "circle-color": tone("#204b36", "#a84521", DOT),
        "circle-opacity": tone(0.95, 0.95, 0.42),
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 0.7, 10, 1.3, 13, 2, 16, 2.6],
      } });
      const ready = !!atlas.current?.image;
      // Two pin layers: yours (done, saved) above the rest, so where pins
      // touch, yours is drawn on top and is placed first.
      for (const [id, filter] of PIN_LAYERS) instance.addLayer(pinLayer(id, filter, ready, allShown.current));
      // District names from the places' own neighbourhoods. They sit between
      // your pins and the rest: yours always show, names come next and the
      // other pins make room for them; markers.js spaces the names by zoom.
      instance.addSource("districts", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "name" });
      for (const band of DISTRICT_BANDS) instance.addLayer({ id: `districts-${band}`, type: "symbol", source: "districts", minzoom: band - 0.4, maxzoom: 15.8, filter: ["==", ["get", "band"], band], layout: {
        "text-field": ["get", "name"], "text-font": MAP_FONT, "text-transform": "uppercase", "text-letter-spacing": 0.12,
        "text-size": ["interpolate", ["linear"], ["zoom"], 12, 11.5, 15, 14], "text-max-width": 8, "text-line-height": 1.1,
        "text-padding": 4,
      }, paint: { "text-color": MAP_COLORS.label, "text-opacity": ["interpolate", ["linear"], ["zoom"], band - 0.4, 0, band, unlessEdge(0.9), 15.4, unlessEdge(0.9), 15.8, 0], "text-halo-color": MAP_COLORS.land, "text-halo-width": 2 } }, "places-mine");
      instance.addSource("here", { type: "geojson", data: hereData(hereRef.current) });
      instance.addLayer({ id: "here-halo", type: "circle", source: "here", paint: { "circle-color": "#2f6fb3", "circle-opacity": 0.18, "circle-radius": 18 } });
      instance.addLayer({ id: "here-dot", type: "circle", source: "here", paint: { "circle-color": "#2f6fb3", "circle-radius": 6, "circle-stroke-color": "#fffefa", "circle-stroke-width": 2.5 } });
      // The selected ones: larger, named at any zoom, always drawn. The names
      // lie under the pins and take a side that is clear of them.
      instance.addLayer({ id: "places-pick-names", type: "symbol", source: "places", filter: ["==", ["get", "id"], ""], layout: {
        "text-field": ["get", "name"], ...nameText(13, 2.2, MAP_FONT_BOLD), "text-variable-anchor-offset": nameSides(), "text-justify": "auto",
        "text-padding": 0, "text-allow-overlap": true,
      }, paint: { ...namePaint, "text-halo-width": 2.4 } });
      instance.addLayer({ id: "places-pick", type: "symbol", source: "places", filter: ["==", ["get", "id"], ""], layout: {
        "icon-image": pinImage(ready, PICKED), "icon-allow-overlap": true, "icon-padding": -10,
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
      const width = instance.getContainer().clientWidth, size = 11.5 + (Math.min(Math.max(instance.getZoom(), 12), 15) - 12) * (2.5 / 3);
      const cut = new Set();
      for (const f of instance.querySourceFeatures("districts")) {
        const [lng, lat] = f.geometry.coordinates, half = (Math.min(f.properties.name.length, 12) * size * 0.8) / 2;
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
      shown.current = { cityId, places, states, front, leaving: { places: current.places, states: current.states, front: current.front } };
    } else {
      shown.current = { cityId, places, states, front, leaving: current.cityId === cityId ? current.leaving : null };
    }
    const instance = map.current;
    if (instance?.getSource("places")) paint();
  }, [places, states, front, cityId, loading]);

  // A new city: fly out of the old one and into it (or jump, for reduced motion).
  useEffect(() => {
    const instance = map.current;
    if (!instance || !center) return;
    before.current = undefined;
    const from = cameraCity.current;
    cameraCity.current = cityId;
    const to = [center.lng, center.lat], view = { center: to, zoom, padding: NO_PAD };
    const setOff = () => {
      heading.current = view;
      instance.once("moveend", () => { if (heading.current === view) heading.current = null; });
    };
    if (from === cityId) {
      // The same city with a better view of it (its list just loaded). A
      // flight already under way is sent on to the new spot.
      if (flight.current) { instance.stop(); instance.easeTo({ ...view, duration: 500 }); setOff(); }
      else instance.jumpTo(view);
      return;
    }
    instance.stop();
    const land = () => {
      flight.current = null;
      instance.setMinZoom(MIN_ZOOM);
      if (shown.current.leaving) { shown.current = { ...shown.current, leaving: null }; paint(); }
      // The last city's photos are let go of.
      for (const id of instance.listImages()) { const key = /^(?:pick)?remote:([^:]+):/.exec(id)?.[1]; if (key && !remotePhotos.current.has(key)) instance.removeImage(id); }
    };
    if (reducedMotion()) { instance.jumpTo(view); land(); return; }
    const here = instance.getCenter(), km = distanceKm(here, center);
    warm(flightTiles(here, center));
    const token = {};
    flight.current = token;
    instance.setMinZoom(3);
    instance.flyTo({ ...view, curve: 1.5, duration: flightMs(km), essential: true });
    setOff();
    instance.once("moveend", () => { if (flight.current === token) land(); });
  }, [cityId, center?.lat, center?.lng, zoom]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !warmTo?.length) return;
    const here = instance.getCenter();
    warm(warmTo.filter(to => distanceKm(here, to) < 1000).flatMap((to) => tilesBetween(here, to, [5, 6])));
  }, [warmTo]);

  const pickedKey = selectedIds.join();
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    // The selected place leaves the badge layer so its label is not drawn twice.
    const apply = () => {
      if (!instance.getLayer("places-pick")) return;
      const large = ["in", ["get", "id"], ["literal", selectedIds]];
      for (const id of ["places-pick-names", "places-pick"]) instance.setFilter(id, large);
      nameSeveral();
      for (const [id, filter] of PIN_LAYERS) instance.setFilter(id, alone ? ["==", ["get", "id"], ""] : selectedIds.length ? ["all", filter, ["!", large]] : filter);
    };
    if (instance.getLayer("places-pick")) apply(); else instance.once("boredone:places", apply);
    askPhotos();
  }, [pickedKey, alone]);

  useEffect(() => {
    map.current?.getSource("here")?.setData(hereData(here));
  }, [here?.lat, here?.lng]);
  useEffect(() => {
    const instance = map.current;
    if (!instance || flight.current) return;
    if (focus?.back) { if (before.current === undefined) before.current = heading.current || { center: instance.getCenter(), zoom: instance.getZoom(), padding: instance.getPadding() }; }
    else {
      const was = before.current;
      before.current = undefined;
      if (!focus && was) instance.easeTo({ ...was, duration: reducedMotion() ? 0 : 450 });
    }
    if (!focus) return;
    const box = instance.getContainer().getBoundingClientRect(), foot = padBottom + NAME_ROOM, padding = { top: padTop, bottom: foot, left: padLeft, right: 0 }, duration = reducedMotion() ? 0 : 450;
    if (focus.points) {
      const view = viewOf(focus.points, box, padding), middle = (padLeft + box.width) / 2;
      across.current = { left: padLeft, right: box.width, at: (lng) => middle + ((lng - view.center[0]) / 360) * 512 * 2 ** view.zoom };
      nameSeveral();
      instance.easeTo({ ...view, padding, duration });
      return;
    }
    const p = instance.project([focus.lng, focus.lat]);
    if (p.x > padLeft + 24 && p.x < box.width - 60 && p.y > padTop && p.y < box.height - foot) return;
    instance.easeTo({ center: [focus.lng, focus.lat], padding, duration });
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
// The map remembers the room it last kept clear; a new city starts without.
const NO_PAD = { top: 0, bottom: 0, left: 0, right: 0 };
// Under a selected pin (px): its name hangs there, on up to three lines.
const NAME_ROOM = 76;
// The view that has all of these points in the part of the map left free.
function viewOf(points, box, padding) {
  const lngs = points.map((p) => p.lng), ups = points.map((p) => Math.log(Math.tan(Math.PI / 4 + (p.lat * Math.PI) / 360)) / (2 * Math.PI));
  const spread = (list) => Math.max(...list) - Math.min(...list), middle = (list) => (Math.max(...list) + Math.min(...list)) / 2;
  const fits = (room, span) => Math.log2(Math.max(24, room - 130, Math.min(80, room - 8)) / 512 / Math.max(span, 1e-7));
  const zoom = Math.max(MIN_ZOOM, Math.min(14, fits(box.width - padding.left - padding.right, spread(lngs) / 360), fits(box.height - padding.top - padding.bottom, spread(ups))));
  return { center: [middle(lngs), middle(points.map((p) => p.lat))], zoom };
}
function dist(instance, point, place) {
  const p = instance.project([place.lng, place.lat]);
  return (p.x - point.x) ** 2 + (p.y - point.y) ** 2;
}
