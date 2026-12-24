// Where you have been: your cities and how far along each one is, then
// everything you ranked, across all of them, and the ways on to Saved,
// Journal and Settings.
import React, { useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import { targetHash } from "../app/routes";
import { placeForOuting } from "../city/cityPlaces";
import { kindLabel } from "../city/placeText";
import MapCredit from "../album/MapCredit";
import PlaceLine from "../album/PlaceLine";
import { RANK_GROUPS } from "../album/ranks.js";
import { useOpenTown, useTowns } from "../album/useTowns.js";
import { VERDICTS } from "../done/boardView";
import { renumber } from "../friends/cityRanks.js";
import SendSheet, { sendable } from "../friends/SendSheet";
import useCityRanks from "../friends/useCityRanks.js";
import PlaceThumb from "../place/PlaceThumb";
import { useLooks } from "../place/looks.js";
import { SortRow } from "../rank/SortRanking";
import { Button, Choice, Icon, PageHead, Row } from "../ui";
import "./YouPage.css";

const TOP = 10;
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default function YouPage() {
  const { account, album, actions, canEdit, outings, done, saves, plans, places, placeById, ready, navigate, openPlace } = useApp();
  const { towns, settled } = useTowns(), openTown = useOpenTown(), been = towns.filter((t) => t.places.length);
  const drawn = useMemo(() => new Map(towns.flatMap((t) => t.places.map((p) => [p.id, p]))), [towns]);
  const townOf = useMemo(() => new Map(towns.flatMap((t) => t.visitIds.map((id) => [id, t.name]))), [towns]);
  // All of it, or one city's, numbered on its own.
  const { groups: all, towns: ranksIn, keyOf } = useCityRanks(), [only, setOnly] = useState(""), [sending, setSending] = useState(false);
  const cities = ranksIn.length > 1 ? ranksIn : [], chosen = cities.some((town) => town.key === only) ? only : "", canSend = sendable(ranksIn).filter((town) => !chosen || town.key === chosen);
  const groups = useMemo(() => (chosen ? Object.fromEntries(RANK_GROUPS.map(({ id }) => [id, renumber(all[id], ({ outing }) => keyOf.get(outing.id) === chosen)])) : all), [all, keyOf, chosen]), ranked = RANK_GROUPS.filter(({ id }) => groups[id].length);
  const [whole, setWhole] = useState({});
  const lookOf = useLooks(done);
  // Only opening its city finds some places their photo; the look kept from then
  // has it, the list's file does not.
  const seen = (outing) => { const look = lookOf(outing); return look?.mapPhoto ? look : null; };
  const here = (outing) => placeForOuting(outing, places, placeById);
  // Two visits to one place count once, also when one was typed by its name.
  const placesBeen = useMemo(() => new Set(done.map((o) => here(o)?.id || `${o.place.name.trim().toLowerCase()}|${townOf.get(o.id)}`)).size, [done, places, placeById, townOf]);

  return (
    <>
      <PageHead title="You" />
      {settled && (done.length > 0
        ? <p className="you-sum">{[been.length > 0 && count(been.length, "city", "cities"), `${count(placesBeen, "place", "places")} been`, saves.length > 0 && `${saves.length} saved`].filter(Boolean).join(" · ")}</p>
        : <div className="empty"><p>You have not been anywhere yet. Open a place and press “I went”, and it shows up here.</p>
          {album.stamps.length > 0 && <Button disabled={!canEdit} onClick={() => actions.tickOff()}>Tick off where you have been</Button>}
          <Button kind={album.stamps.length ? "text" : "main"} onClick={() => navigate("list")}>Pick a place</Button></div>)}

      {been.length > 0 && <section aria-label="Your cities">
        <h2 className="group-title">Your cities</h2>
        <ul className="rows">
          {been.map((town) => {
            const last = done.find((o) => town.visitIds.includes(o.id)), [, had, all] = town.count.match(/^(\d+) of (\d+)$/) || [];
            const place = (last && (here(last) || seen(last))) || town.places.find((p) => p.id === last?.place.id || p.name === last?.place.name) || (last && lookOf(last)) || town.places[0];
            return (
              <li key={town.id}>
                <Row lead={<PlaceThumb place={place} own={last?.photos[0]} />} title={town.name} detail={town.count} trail={<Icon name="forward" size={18} />} onClick={() => openTown(town)}>
                  {all && <span className="progress"><span style={{ width: `${(had / all) * 100}%` }} /></span>}
                </Row>
              </li>
            );
          })}
        </ul>
      </section>}

      {done.length > 0 && <section aria-label="Your ranking">
        <h2 className="group-title">Your ranking</h2>
        <SortRow />
        {cities.length > 0 && <Choice label="City" options={[{ value: "", label: "All" }, ...cities.map(({ key, name }) => ({ value: key, label: name }))]} value={chosen} onChange={setOnly} />}
        {!ranked.length && <p className="empty-line">Say how a place was when you add a visit, and your ranking starts here.</p>}
        {ranked.map(({ id, name }) => {
          const list = groups[id], more = list.length > TOP && !whole[id];
          return (
            <div key={id} className="you-group">
              <h3 className="eyebrow">{name}</h3>
              {VERDICTS.map(({ value, label }) => {
                const said = (more ? list.slice(0, TOP) : list).filter((row) => row.tier === value);
                return said.length > 0 && <React.Fragment key={value}>
                  <h4 className="you-said">{label}</h4>
                  <ol className="rows">
                    {said.map(({ outing, rank }) => {
                      const place = here(outing);
                      return <li key={outing.id}><PlaceLine number={rank || " "} own={outing.photos[0]} place={{ ...(place || seen(outing) || drawn.get(outing.place.id) || lookOf(outing)), name: outing.place.name }}
                        fact={[kindLabel(outing.place.category), townOf.get(outing.id)].filter(Boolean).join(" · ")}
                        onClick={() => (place ? openPlace(place) : navigate(targetHash("journal", outing.id)))} /></li>;
                    })}
                  </ol>
                </React.Fragment>;
              })}
              {more && <Button kind="plain" className="wide" onClick={() => setWhole((was) => ({ ...was, [id]: true }))}>Show all {list.length}</Button>}
            </div>
          );
        })}
        {canSend.length > 0 && <Button kind="plain" className="wide you-send" onClick={() => setSending(true)}>Send to a friend</Button>}
      </section>}

      <nav className="you-more" aria-label="More">
        <ul className="rows">
          {[["pile", "Saved", saves.length ? count(saves.length, "place", "places") : ready ? "Nothing yet" : ""],
            ["journal", "Journal", [(ready || done.length > 0) && (done.length ? count(done.length, "visit", "visits") : "No visits yet"), plans.length > 0 && `${plans.length} planned`].filter(Boolean).join(", ")],
            ["settings", "Settings", account ? "Backup and account" : "Backup"]].map(([page, name, fact]) => (
            <li key={page}><Row title={name} trail={<>{fact}<Icon name="forward" size={18} /></>} onClick={() => navigate(page)} /></li>
          ))}
        </ul>
      </nav>
      <MapCredit className="note" />
      {sending && <SendSheet town={chosen} onClose={() => setSending(false)} />}
    </>
  );
}
