// What a place you saved, planned or visited looks like while another city is
// open: its photo, its line, its part of town and its city. The journal's own
// record holds none of these, so they are kept beside it on this device, filled
// in whenever the place's city is open (useAlbum.js) and from its list's file
// when that has not been. Losing them loses nothing you wrote.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { albumPlaces, albumRowFor, albumRowNear, morePlaces, sparePlaces } from "../album/album.js";
import { loadAlbum, loadMore } from "../album/albumData.js";
import { cityOfVisit } from "../album/cities.js";
import { useApp } from "../app/AppContext.js";
import { distanceM } from "../cityBoard.js";
import { isSuppressedVenue } from "../venueCorrections.js";
import { withoutDocks } from "../venues.js";
import { placeForOuting } from "../city/cityPlaces.js";
import { cityFromList } from "../city/worldCities.js";

const KEY = "boredone.place-looks.v1", MOST = 1500;
// place id -> {mapPhoto, line, district, title, city, at}, the oldest first; at:
// the place's id on its city's map, where the record has an older one.
let looks = null;
const heard = new Set(), tell = () => { for (const again of heard) again(); };
function all() {
  if (!looks) {
    let kept = [];
    try { kept = JSON.parse(localStorage.getItem(KEY)); } catch { /* Unreadable: it fills up again. */ }
    looks = new Map(Array.isArray(kept) ? kept.filter((pair) => Array.isArray(pair) && typeof pair[0] === "string" && pair[1] && typeof pair[1] === "object") : []);
  }
  return looks;
}
function keep(next) {
  looks = next;
  try { if (next.size) localStorage.setItem(KEY, JSON.stringify([...next])); else localStorage.removeItem(KEY); } catch { /* Storage full: they last until the app closes. */ }
  tell();
}
if (typeof window !== "undefined") window.addEventListener("storage", (event) => { if (event.key === KEY || event.key === null) { looks = null; tell(); } });
export const forgetLooks = () => keep(new Map());

// Keeps the looks of the outings that are in this city. places, placeById: all
// the city has; what it does not know this time (no photo yet) stays as it was.
export function rememberLooks(outings, city, places, placeById = new Map(places.map((place) => [place.id, place]))) {
  const next = new Map(all()), { id, name, detail, center, radiusKm } = city;
  let changed = false;
  for (const outing of outings) {
    const place = placeForOuting(outing, places, placeById);
    if (!place) continue;
    const key = outing.place.id, old = next.get(key), { mapPhoto, line, district, title } = place;
    const seen = { ...(mapPhoto && { mapPhoto }), ...(line && { line }), ...(district && { district }), ...(title && { title }), city: { id, name, detail, center, radiusKm }, ...(place.id !== key && { at: place.id }) };
    const look = { ...old, ...seen };
    if (JSON.stringify(look) === JSON.stringify(old)) continue;
    next.delete(key); next.set(key, look);
    changed = true;
  }
  if (!changed) return;
  for (const key of next.keys()) { if (next.size <= MOST) break; next.delete(key); }
  keep(next);
}

// The place of a save, plan or visit, with its looks when they are known. For
// one that is not among the open city's places (placeForOuting finds those).
export function lookOf(outing) {
  const place = outing?.place, look = place && all().get(place.id);
  return look ? { ...place, ...look } : place || null;
}

// Your places that were seen in this city before and are not among its places
// now, as they looked then.
export function yoursIn(outings, city, places) {
  const mine = new Map(), byId = new Map(places.map((place) => [place.id, place]));
  for (const outing of outings) {
    const look = all().get(outing?.place?.id);
    if (!look?.city?.center || !Number.isFinite(outing.place.lat)) continue;
    // A downloaded city may have been opened under its list's id too.
    if (look.city.id !== city.id && !(city.nearby && distanceM(look.city.center, city.center) < 8000)) continue;
    const { city: _city, at, ...rest } = lookOf(outing), id = at || rest.id;
    if (!mine.has(id) && !placeForOuting(outing, places, byId)) mine.set(id, { ...rest, id });
  }
  return withoutDocks([...mine.values()]).filter((place) => !isSuppressedVenue(place));
}

// The city a place is in: {key, name, city}, key being the open list's id when
// it is that one (album.id) and city what setCityId opens; null when unknown.
export function townOf(outing, { index, cities }) {
  const look = lookOf(outing)?.city, listed = /^al:/.test(outing?.place?.id || "");
  const near = listed || !look ? cityOfVisit(outing, index, cities) : null, row = near ? near.row : albumRowFor(look, index);
  if (row) return { key: row[0], name: row[1], city: (!listed && look) || cityOfRow(row, index, cities) };
  if (near || look) return { key: near?.id || `near:${look.id}`, name: (near || look).name, city: look || cities.find((city) => city.id === near.cityId) || null };
  return null;
}
// The one you already have open or opened before, else the list's own.
const cityOfRow = (row, index, cities) => cities.find((city) => city.name === row[1] && city.center && distanceM(city.center, { lat: row[4], lng: row[5] }) < 40000) || cityFromList(row, index);

// lookOf, new each time there is more to show. Listed places whose city has not
// been open on this device are looked up in their list's file, once.
const asked = new Set();
export function useLooks(outings) {
  const { album: { index }, cities } = useApp();
  const now = useSyncExternalStore(subscribe, all, all);
  useEffect(() => {
    if (!index) return;
    const files = new Map();
    for (const outing of outings) {
      const id = outing.place?.id || "", [kind, list] = id.split(":");
      if (now.has(id) || asked.has(id) || (kind !== "al" && kind !== "wd")) continue;
      const row = kind === "al" ? index.find((r) => r[0] === list) : albumRowNear(outing.place, index);
      if (!row) continue;
      asked.add(id);
      if (!files.has(row)) files.set(row, []);
      files.get(row).push(outing);
    }
    for (const [row, mine] of files) {
      Promise.all([loadAlbum(row[0]), mine.some(({ place }) => place.id.startsWith("wd:")) ? loadMore(row[0]) : []]).then(([file, more]) => rememberLooks(mine, cityOfRow(row, index, cities), [...albumPlaces(file), ...sparePlaces(file), ...morePlaces(more)]),
        () => { for (const { place } of mine) asked.delete(place.id); });
    }
  }, [outings, index, now]);
  return useCallback((outing) => lookOf(outing), [now]);
}
function subscribe(again) { heard.add(again); return () => heard.delete(again); }
