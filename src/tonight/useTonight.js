import { useEffect, useMemo, useRef, useState } from "react";
import { decideTonight } from "../decide.js";
import { placeForOuting } from "../city/cityPlaces.js";
import { readNight, writeNight } from "./night.js";
import { inPlace, outingTypeOptions, passedPick, pickView, poolKey, sessionDate, tonightContext, tonightSaves } from "./tonightModel.js";

// Tonight's Three for the map. The three stay put while you act on them:
// going, saving or marking one done does not reshuffle the list under your
// thumb, and nor does coming back from Directions; the choices, "Not tonight",
// "Three others", a new location, events arriving, the next half hour or the
// city changing do. Opening Tonight again reads the journal afresh (refresh),
// and nothing is worked out before the first time.
// Two kinds of passing by: "Three others" were only seen, and come round again
// with "Start again"; "Not tonight" is no until 5 am, whatever else you choose
// (night.js).
// Only this city's placed saves are candidates (tonightSaves): a save counts
// when its place is one of the city's or lies within the city's reach. A note
// with no place yet stays under Saved. Distance is measured from you, else from the city's centre,
// so a save 280 km away is never tonight's pick.
//   listed: Set of the ids on the city's list, which comes before the rest of `places`
export default function useTonight({ cityId, places, listed, placeById, saves, outings, ranks, ready, here, events, center, radiusKm = 10 }) {
  const [company, setCompany] = useState(null), [energy, setEnergy] = useState(null);
  const [selection, setSelection] = useState(() => ({ cityId, family: 'all', seen: [] }));
  const active = selection.cityId === cityId ? selection : { cityId, family: 'all', seen: [] };
  const { family, seen } = active;
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5 * 60000);
    const refresh = () => { if (document.visibilityState === 'visible') setNow(new Date()); };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  useEffect(() => { setSelection({ cityId, family: 'all', seen: [] }); }, [cityId]);
  const today = sessionDate(now), halfHour = `${today} ${now.getHours()}:${now.getMinutes() >> 5 ? 30 : 0}`;
  const [opened, setOpened] = useState(0), [kept, setKept] = useState(() => readNight(today));
  const night = kept.night === today ? kept : readNight(today);
  // On whatever another tab left.
  const keep = (change) => { const next = change(readNight(today)); writeNight(next); setKept(next); };
  const journal = useRef({});
  journal.current = { saves, outings, ranks, now };
  const hereKey = here ? `${here.lat.toFixed(4)},${here.lng.toFixed(4)}` : "";
  const pool = useMemo(() => poolKey(places, listed), [places, listed]);
  const refusedKey = night.refused.map((row) => row.id).join();
  const result = useMemo(() => {
    if (!opened || !places.length) return null;
    const { saves: s, outings: o, ranks: order, now: at } = journal.current;
    const local = tonightSaves(s, { places, placeById, center, reach: radiusKm + 15 });
    return decideTonight({ saves: local, places, listed, events, outings: o, ranks: order, refused: night.refused, exclude: seen, seed, family, context: tonightContext({ now: at, location: here || center, companions: company, energy }) });
  }, [pool, events, company, energy, seen, refusedKey, seed, family, hereKey, halfHour, opened, ready, cityId]);
  const placeOf = (place) => placeForOuting({ place }, places, placeById);
  // Until you ask for others, one that goes leaves its spot to the next, and
  // the two beside it stay where they are.
  const turn = [cityId, family, company, energy, seed, opened].join(), last = useRef({ turn: "", ids: [] });
  const picks = useMemo(() => {
    const views = result ? result.picks.map((pick) => pickView(pick, { location: here, placeOf })) : [];
    const next = last.current.turn === turn ? inPlace(views, last.current.ids) : views;
    last.current = { turn, ids: next.map((pick) => pick.id) };
    return next;
  }, [result, hereKey, places]);
  return {
    picks, now, family, types: outingTypeOptions(result), pool: result?.pool || 0, left: result?.left || 0, explain: result?.explain,
    refresh() { setNow(new Date()); setKept(readNight(sessionDate(new Date()))); setOpened((n) => n + 1); if (result && !picks.length) setSelection({ cityId, family, seen: [] }); },
    setFamily: value => setSelection({ cityId, family: value, seen: [] }),
    company, setCompany,
    energy, setEnergy,
    refuse: (pick) => keep((was) => ({ ...was, refused: [...was.refused, passedPick(pick)] })),
    restore: (pick) => keep((was) => ({ ...was, refused: was.refused.filter((row) => row.id !== pick.id) })),
    asked: night.asked, answer: (id) => keep((was) => ({ ...was, asked: [...was.asked, id] })),
    // The next ones, or from the top once there are none.
    more: () => { setSelection({ ...active, seen: result?.left ? [...seen, ...picks.map(passedPick)] : [] }); setSeed(n => n + 1); },
  };
}
