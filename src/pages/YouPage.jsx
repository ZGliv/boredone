// Where you have been: every city on one map at its true spot, what you have
// saved, and everything you ranked, across all cities.
import React, { useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import { targetHash } from "../app/routes";
import { placeForOuting } from "../city/cityPlaces";
import CityMaps, { useTowns } from "../album/CityMaps";
import MapCredit from "../album/MapCredit";
import PlaceLine from "../album/PlaceLine";
import { RANK_GROUPS, standings } from "../album/ranks.js";
import { Word } from "../ui";
import "./YouPage.css";

const TOP = 10, FIRST_SAVED = 4;
const visits = (n) => (n ? `${n} ${n === 1 ? "visit" : "visits"}` : "No visits yet");

export default function YouPage() {
  const { account, outings, done, saves, plans, ranks, places, placeById, ready, navigate, openPlace } = useApp();
  const { towns, settled } = useTowns(), been = towns.filter((t) => t.places.length);
  const drawn = useMemo(() => new Map(towns.flatMap((t) => t.places.map((p) => [p.id, p]))), [towns]);
  const townOf = useMemo(() => new Map(towns.flatMap((t) => t.visitIds.map((id) => [id, t.name]))), [towns]);
  const { groups } = useMemo(() => standings(ranks, outings), [ranks, outings]);
  const [whole, setWhole] = useState({});
  const here = (outing) => placeForOuting(outing, places, placeById);
  const placed = saves.filter((s) => s.place);

  return (
    <div className="map-page you-page">
      <h1 className="sr-only">You</h1>
      <CityMaps towns={towns} />
      <Word side="right" over className="map-page-back" onClick={() => navigate("map")}>Map</Word>
      <div className="map-page-side">
        {settled && !done.length && <p className="you-start">You have not been anywhere yet. Open a place and press “I went”, and it shows up here.</p>}

        {saves.length > 0 && <section aria-label="Saved">
          <h2 className="t-caps">Saved</h2>
          <ul className="lines">
            {placed.slice(0, FIRST_SAVED).map((save) => {
              const place = here(save);
              return <li key={save.id}><PlaceLine place={{ ...(place || save.place), name: save.place.name }} state="saved" fact="" onClick={() => openPlace(place || save.place)} /></li>;
            })}
          </ul>
          <Word side="left" className="you-all" onClick={() => navigate("pile")}>{saves.length > 1 ? `All ${saves.length} saved` : "Open saved"}</Word>
        </section>}

        {RANK_GROUPS.map(({ id, name }) => {
          const list = groups[id], more = list.length > TOP && !whole[id];
          return list.length > 0 && <section key={id} aria-label={`Your ranking, ${name}`}>
            <h2 className="t-caps">{name}<small>your ranking</small></h2>
            <ol className="lines">
              {(more ? list.slice(0, TOP) : list).map((outing, i) => {
                const place = here(outing);
                return <li key={outing.id}><PlaceLine number={i + 1} place={{ ...(place || drawn.get(outing.place.id) || outing.place), name: outing.place.name }} state="done" fact={been.length > 1 ? townOf.get(outing.id) || "" : ""}
                  onClick={() => (place ? openPlace(place) : navigate(targetHash("journal", outing.id)))} /></li>;
              })}
            </ol>
            {more && <Word side="left" className="you-all" onClick={() => setWhole((was) => ({ ...was, [id]: true }))}>All {list.length}</Word>}
          </section>;
        })}
        {done.length > 0 && !groups.food.length && !groups.go.length && <p className="you-start">Say how a place was when you add a visit, and your ranking starts here.</p>}

        <nav className="you-more" aria-label="More">
          {[["pile", "Saved", saves.length ? `${saves.length} ${saves.length === 1 ? "place" : "places"}` : ready ? "Nothing yet" : ""],
            ["journal", "Journal", [(ready || done.length > 0) && visits(done.length), plans.length > 0 && `${plans.length} planned`].filter(Boolean).join(", ")],
            ["settings", "Settings", account ? "Backup and account" : "Backup"]].map(([page, name, fact]) => (
            <button key={page} type="button" className="choice-line" onClick={() => navigate(page)}><b className="set">{name}</b><span>{fact}</span></button>
          ))}
        </nav>
        <MapCredit />
      </div>
    </div>
  );
}
