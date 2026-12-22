import { useEffect, useMemo, useState } from "react";
import { matchVisits } from "../cityBoard.js";
import { placeStates } from "../city/cityPlaces.js";
import { albumPlaces, albumRowFor, atStamps, mergePlaces, nearbyAlbumPlaces, spareFor, stampKey, stampVisits } from "./album.js";
import { loadAlbum, loadAlbumIndex, mergeSwaps, readSwaps, watchSwaps, writeSwaps } from "./albumData.js";

// The open city's list ("album" in code), and the one set of places every
// screen uses: the list's own ("stamps") plus everything else the nearby
// guide has.
//   status: "loading" | "ready" (a written list) | "nearby" (a list made
//   from the map guide) | "error" | "empty"
export default function useAlbum(city, outings) {
  const [index, setIndex] = useState(null), [loaded, setLoaded] = useState({ id: "", album: null, failed: false });
  const [indexFailed, setIndexFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const [swaps, setSwaps] = useState(readSwaps);
  useEffect(() => watchSwaps(() => setSwaps(readSwaps())), []);
  useEffect(() => {
    let live = true;
    setIndexFailed(false);
    loadAlbumIndex().then((rows) => { if (live) setIndex(rows); }, () => { if (live) setIndexFailed(true); });
    return () => { live = false; };
  }, [attempt]);
  const center = city.city?.center;
  const row = useMemo(() => albumRowFor(city.city, index), [index, city.cityId, city.city?.name, center?.lat, center?.lng]);
  const id = row?.[0] || "";
  useEffect(() => {
    if (!id) return;
    let live = true;
    loadAlbum(id).then((album) => { if (live) setLoaded({ id, album, failed: false }); }, () => { if (live) setLoaded({ id, album: null, failed: true }); });
    return () => { live = false; };
  }, [id, attempt]);
  const album = id && loaded.id === id ? loaded.album : null, failed = indexFailed || (id && loaded.id === id && loaded.failed);
  const written = useMemo(() => albumPlaces(album, swaps[id]), [album, swaps, id]);
  const makeNearby = !album && (index && !id || failed);
  const nearby = useMemo(() => (makeNearby && city.places.length
    ? nearbyAlbumPlaces(city.places, center, new Set(matchVisits(city.places, outings).keys())) : []), [makeNearby, city.places, outings, center?.lat, center?.lng]);
  const chosen = album ? written : nearby;
  const places = useMemo(() => mergePlaces(chosen, city.places), [chosen, city.places]);
  const placeById = useMemo(() => new Map(places.map((place) => [place.id, place])), [places]);
  // The merged records, so a place on the list carries the guide's photo and address too.
  const stamps = useMemo(() => chosen.map((stamp) => placeById.get(stamp.id)), [chosen, placeById]);
  // Every place by its own records, then the list's with their branches.
  const states = useMemo(() => new Map([...placeStates(places, outings), ...placeStates(stamps, atStamps(stamps, outings))]), [places, stamps, outings]);
  const visits = useMemo(() => stampVisits(stamps, outings), [stamps, outings]);
  const status = album ? "ready" : nearby.length ? "nearby" : !index && !failed || (id && !failed) || city.status === "loading" ? "loading" : failed || city.status === "error" ? "error" : "empty";

  // change: this list's swaps -> its new ones, on whatever another tab left.
  const setSwap = (change) => setSwaps((now) => { const all = { ...now, [id]: change(now[id] || {}) }; writeSwaps(all); return all; });
  return {
    addSwaps: (kept) => setSwaps((now) => { const all = mergeSwaps(now, kept); writeSwaps(all); return all; }),
    forgetSwaps: () => { setSwaps({}); writeSwaps({}); },
    id: id || `near:${city.cityId}`, name: row?.[1] || city.city?.name || "", guide: album?.guide || "", source: album?.source || "", center: row ? { lat: row[4], lng: row[5] } : null,
    // The written list did not load; what shows was made from the map instead.
    standIn: status === "nearby" && !!failed,
    index, status, stamps, visits, places, placeById, states, swaps,
    retry: () => { setAttempt((n) => n + 1); if (city.status === "error") city.retry(); },
    // Takes a place off the list for the next spare. Returns the new place's
    // name and an undo, or null when there is nothing left to swap in.
    swap(place) {
      if (!album) return null;
      const mine = swaps[id] || {}, spare = spareFor(album, mine, place);
      if (!spare) return null;
      const key = stampKey(place);
      setSwap((now) => ({ ...now, [key]: spare.i }));
      return { name: spare.n, undo: () => setSwap(({ [key]: _, ...rest }) => rest) };
    },
  };
}
