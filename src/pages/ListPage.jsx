// The city's album: every stamp to collect, how far along you are, and the
// one to go for next.
import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import { directions } from "../app/routes";
import useHashTarget from "../app/useHashTarget";
import CitySwitcher from "../city/CitySwitcher";
import { distanceText } from "../city/placeText";
import { nextStamps, setCounts, standing } from "../album/album.js";
import { likedSets, rankedVisits, RANK_GROUPS } from "../album/ranks.js";
import LevelBar from "../album/LevelBar";
import Stamp from "../album/Stamp";
import StampSheet from "../album/StampSheet";
import useHere from "../tonight/useHere";
import { Button, Icon } from "../ui";
import "../album/album.css";

export default function ListPage() {
  const { album, states, outings, ranks, cities, cityId, setCityId, cityError } = useApp();
  const { stamps, visits } = album;
  const { here, status: hereStatus, locate } = useHere();
  const [set, setSet] = useState("all"), [open, setOpen] = useState(null), [skip, setSkip] = useState([]);
  const [target, clearTarget] = useHashTarget("list");
  useEffect(() => { setSet("all"); setOpen(null); setSkip([]); }, [album.id]);
  useEffect(() => {
    if (!target || !stamps.length) return;
    if (stamps.some((s) => s.id === target)) setOpen(target);
    clearTarget();
  }, [target, stamps]);
  const byId = useMemo(() => new Map(outings.map((o) => [o.id, o])), [outings]);
  const visitOf = (stamp) => byId.get(visits.get(stamp.id)?.outingId) || null;
  // Going back with a camera counts: the stamp shows the first visit that has a photo.
  const shownVisit = (stamp) => {
    const first = visitOf(stamp);
    if (!first || first.photos.length) return first;
    return outings.find((o) => o.status === "visited" && o.photos.length && o.place?.id === first.place.id) || first;
  };
  const counts = useMemo(() => setCounts(stamps, states), [stamps, states]);
  const level = standing(visits.size, stamps.length);
  const next = useMemo(() => nextStamps(stamps, states, { here, liked: likedSets(outings), skip })[0], [stamps, states, here, outings, skip]);
  const scores = useMemo(() => new Map(RANK_GROUPS.flatMap((g) => rankedVisits(ranks, outings, g.id)).map((row) => [row.outing.id, row.score])), [ranks, outings]);
  const shown = set === "all" ? stamps : stamps.filter((s) => s.set === set);
  const picked = open && stamps.find((s) => s.id === open);
  const far = next?.km > 60;

  return (
    <div className="album">
      <CitySwitcher cities={cities} cityId={cityId} onChange={setCityId} />
      {album.status === "loading" && <p className="page-status" role="status">Opening the album…</p>}
      {album.status === "error" && <p className="page-status" role="alert">{cityError || "This list didn't load."}<button type="button" onClick={album.retry}>Retry</button></p>}
      {album.status === "empty" && <p className="empty-line">No places are mapped here yet. Try a bigger town nearby.</p>}
      {stamps.length > 0 && <>
        <header className="album-head">
          <h1><span className="t-num album-done">{level.done}</span><span className="album-of"> of {level.total} stamps</span></h1>
          <p className="album-level">{level.complete ? "Album finished. You're a local." : <><b>{level.name}</b> · {level.toNext} to {level.next === level.total ? "finish the album" : "the next level"}</>}</p>
          <LevelBar standing={level} />
        </header>

        {next && (
          <section className="next" aria-label="Next stamp">
            <button type="button" className="next-main" onClick={() => setOpen(next.stamp.id)}>
              <Stamp size="sm" place={next.stamp} />
              <span className="next-text">
                <span className="t-caps">Go here next</span>
                <span className="next-name">{next.stamp.name}</span>
                <span className="next-why">{[next.why, !far && distanceText(next.km)].filter(Boolean).join(" · ") || next.stamp.line}</span>
              </span>
            </button>
            <div className="next-actions">
              <Button variant="primary" icon="directions" href={directions(next.stamp)}>Directions</Button>
              <Button variant="quiet" icon="shuffle" aria-label="Suggest another" onClick={() => setSkip((ids) => (ids.length + 1 >= stamps.length - visits.size ? [] : [...ids, next.stamp.id]))} />
              {!here && hereStatus !== "denied" && <Button variant="quiet" icon="locate" onClick={locate}>{hereStatus === "asking" ? "Finding you" : "Near me"}</Button>}
            </div>
          </section>
        )}

        <div className="set-chips" role="radiogroup" aria-label="Show">
          <button type="button" role="radio" aria-checked={set === "all"} onClick={() => setSet("all")}>All</button>
          {counts.map((row) => (
            <button key={row.id} type="button" role="radio" aria-checked={set === row.id} onClick={() => setSet(row.id)}>
              {row.done === row.total && <Icon name="check" size={14} />}{row.name} <span className="t-tab">{row.done}/{row.total}</span>
            </button>
          ))}
        </div>

        <ul className="stamp-grid">
          {shown.map((stamp) => {
            const visit = shownVisit(stamp), state = states.get(stamp.id);
            return (
              <li key={stamp.id}>
                <button type="button" onClick={() => setOpen(stamp.id)} aria-label={`${stamp.number}, ${stamp.name}, ${visit ? "stamped" : state ? "saved" : "not yet"}`}>
                  <Stamp place={stamp} photo={visit?.photos[0]} date={visits.get(stamp.id)?.visitDate} saved={!!state && !visit} />
                </button>
              </li>
            );
          })}
        </ul>
        <p className="album-source">
          {album.source === "wikipedia" ? <>Picked from Wikipedia articles about {album.name}, by their volunteer writers, shortened, under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. It knows the sights better than the food, so add the places you eat under Saved.</>
            : album.status === "ready" ? <>Picked from the <a href={stamps[0].sourceUrl} target="_blank" rel="noreferrer">Wikivoyage guide to {album.name}</a> by its volunteer writers, shortened, under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. Places close and move, so check before a long trip.</>
            : <>Nobody has written a guide to {album.name} yet, so this is a shorter list made from nearby places on the map. Check details before going.</>}
        </p>
      </>}
      {picked && <StampSheet key={picked.id} place={picked} visit={shownVisit(picked)} score={scores.get(visits.get(picked.id)?.outingId)} here={here} onClose={() => setOpen(null)} />}
    </div>
  );
}
