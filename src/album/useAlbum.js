import { useEffect, useMemo, useState } from "react";
import { matchVisits } from "../cityBoard.js";
import { placeStates } from "../city/cityPlaces.js";
import { forgetLooks, rememberLooks, yoursIn } from "../place/looks.js";
import { albumPlaces, albumRowFor, atStamps, mergePlaces, morePlaces, nearbyAlbumPlaces, spareFor, sparePlaces, stampKey, stampVisits, visitedBeyond } from "./album.js";
import { countParts, districts } from "./districts.js";
import { loadAlbum, loadAlbumIndex, loadMore, mergeSwaps, readSwaps, watchSwaps, writeSwaps } from "./albumData.js";

// The open city's list ("album" in code), and the one set of places every
// screen uses: the list's own ("stamps"), then its spares and the sights
// beyond it, then everything else the nearby guide has.
//   status: "loading" | "ready" (a written list) | "nearby" (a list made
//   from the map guide) | "error" | "empty"
export default function useAlbum(city, outings) {
  const [index, setIndex] = useState(null), [loaded, setLoaded] = useState({ id: "", album: null, failed: false }), [beyond, setBeyond] = useState({ id: "", rows: [] });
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
    loadMore(id).then((rows) => { if (live) setBeyond({ id, rows }); });
    return () => { live = false; };
  }, [id, attempt]);
  const album = id && loaded.id === id ? loaded.album : null, failed = indexFailed || (id && loaded.id === id && loaded.failed);
  const written = useMemo(() => albumPlaces(album, swaps[id]), [album, swaps, id]);
  const makeNearby = !album && (index && !id || failed);
  const nearby = useMemo(() => (makeNearby && city.places.length
    ? nearbyAlbumPlaces(city.places, center, new Set(matchVisits(city.places, outings).keys())) : []), [makeNearby, city.places, outings, center?.lat, center?.lng]);
  const chosen = album ? written : nearby;
  const others = useMemo(() => [...sparePlaces(album, swaps[id]), ...morePlaces(beyond.id === id ? beyond.rows : [])], [album, swaps, id, beyond]);
  const known = useMemo(() => mergePlaces(chosen, mergePlaces(others, city.places)), [chosen, others, city.places]);
  // And yours that have not come this time: the sights beyond the list are slow
  // or failed, or the wider area you found one in is no longer kept.
  const places = useMemo(() => { const mine = city.city ? yoursIn(outings, city.city, known) : []; return mine.length ? [...known, ...mine] : known; }, [known, outings, city.cityId]);
  const placeById = useMemo(() => new Map(places.map((place) => [place.id, place])), [places]);
  // The merged records, so a place on the list carries the guide's photo and address too.
  const stamps = useMemo(() => chosen.map((stamp) => placeById.get(stamp.id)), [chosen, placeById]);
  // Every place by its own records, then the list's with their branches.
  const states = useMemo(() => new Map([...placeStates(places, outings), ...placeStates(stamps, atStamps(stamps, outings))]), [places, stamps, outings]);
  const visits = useMemo(() => stampVisits(stamps, outings), [stamps, outings]);
  // The parts of town it falls into, the same ones on every screen.
  const grouped = useMemo(() => (stamps.length ? districts(stamps, stamps[0], { city: row?.[1] }) : []), [stamps, row]);
  const parts = useMemo(() => countParts(grouped, visits), [grouped, visits]);
  const visitedElsewhere = useMemo(() => visitedBeyond(stamps, places, outings), [stamps, places, outings]);
  const status = album ? "ready" : nearby.length ? "nearby" : !index && !failed || (id && !failed) || city.status === "loading" ? "loading" : failed || city.status === "error" ? "error" : "empty";
  // Your places here keep their photo and line for when another city is open.
  useEffect(() => { if (city.city && (status === "ready" || status === "nearby")) rememberLooks(outings, city.city, places, placeById); }, [outings, places, status]);

  // change: this list's swaps -> its new ones, on whatever another tab left.
  const setSwap = (change) => setSwaps((now) => { const all = { ...now, [id]: change(now[id] || {}) }; writeSwaps(all); return all; });
  return {
    addSwaps: (kept) => setSwaps((now) => { const all = mergeSwaps(now, kept); writeSwaps(all); return all; }),
    // With "Delete everything", as are the looks of your places.
    forgetSwaps: () => { setSwaps({}); writeSwaps({}); forgetLooks(); },
    id: id || `near:${city.cityId}`, name: row?.[1] || city.city?.name || "", guide: album?.guide || "", source: album?.source || "", center: row ? { lat: row[4], lng: row[5] } : null,
    // The written list did not load; what shows was made from the map instead.
    standIn: status === "nearby" && !!failed,
    // Whether the sights beyond the list are in, and whether they failed to come.
    settled: !id || beyond.id === id, beyondFailed: beyond.id === id && !beyond.rows,
    index, status, stamps, parts, visits, visitedElsewhere, places, placeById, states, swaps,
    retry: () => { setAttempt((n) => n + 1); if (city.status === "error") city.retry(); },
    canSwap: (place) => !!album && !!spareFor(album, swaps[id] || {}, place),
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
