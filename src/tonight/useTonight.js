import { useEffect, useMemo, useRef, useState } from "react";
import { decideTonight } from "../decide.js";
import { placeForOuting } from "../city/cityPlaces.js";
import { outingTypeOptions, pickView, tonightContext, tonightSaves } from "./tonightModel.js";

// Tonight's Three for the map. The three stay put while you act on them:
// going, saving or marking one done does not reshuffle the list under your
// thumb; the choices, "Not tonight", "Three others", a new location, events
// arriving or the city changing do. Opening Tonight again reads the journal
// afresh (refresh), and starts over once every place has been passed by.
// Only this city's placed saves are candidates (tonightSaves): a save counts
// when its place is one of the city's or lies within the city's reach. A note
// with no place yet stays under Saved. Distance is measured from you, else from the city's centre,
// so a save 280 km away is never tonight's pick.
export default function useTonight({ cityId, places, placeById, saves, outings, ready, here, events, center, radiusKm = 10 }) {
  const [company, setCompany] = useState(null), [energy, setEnergy] = useState(null);
  const [selection, setSelection] = useState(() => ({ cityId, family: 'all', exclude: [] }));
  const active = selection.cityId === cityId ? selection : { cityId, family: 'all', exclude: [] };
  const { family, exclude } = active;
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
  useEffect(() => { setSelection({ cityId, family: 'all', exclude: [] }); }, [cityId]);
  const journal = useRef({ saves, outings });
  journal.current = { saves, outings };
  const hereKey = here ? `${here.lat.toFixed(4)},${here.lng.toFixed(4)}` : "";
  const result = useMemo(() => {
    if (!places.length) return null;
    const { saves: s, outings: o } = journal.current;
    const local = tonightSaves(s, { places, placeById, center, reach: radiusKm + 15 });
    return decideTonight({ saves: local, places, events, outings: o, exclude, seed, family, context: tonightContext({ now, location: here || center, companions: company, energy }) });
  }, [places, events, company, energy, exclude, seed, family, hereKey, now, ready, cityId]);
  const placeOf = (place) => placeForOuting({ place }, places, placeById);
  const picks = useMemo(() => (result ? result.picks.map((pick) => pickView(pick, { location: here, placeOf })) : []), [result, hereKey]);
  return {
    picks, now, family, types: outingTypeOptions(result), pool: result?.pool || 0, explain: result?.explain,
    refresh() { setNow(new Date()); if (result && !result.pool) setSelection({ cityId, family, exclude: [] }); },
    setFamily: value => setSelection({ cityId, family: value, exclude: [] }),
    company, setCompany,
    energy, setEnergy,
    notTonight: (id) => setSelection(current => ({ ...active, exclude: [...(current.cityId === cityId && current.family === family ? current.exclude : []), id] })),
    more: () => { setSelection(current => ({ ...active, exclude: [...new Set([...(current.cityId === cityId && current.family === family ? current.exclude : []), ...picks.map(p => p.id)])] })); setSeed(n => n + 1); },
  };
}
