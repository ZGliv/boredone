// The list: the open city's places to go, by the part of town they are in; and
// beside it everything else the city has. The same page in every city.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { targetHash } from "../app/routes";
import useHashTarget from "../app/useHashTarget";
import { distanceM } from "../cityBoard.js";
import { finishedParts, inOrder } from "../album/districts.js";
import { SETS } from "../album/kinds.js";
import { standings } from "../album/ranks.js";
import MapCredit from "../album/MapCredit";
import { count } from "../city/placeText.js";
import { awayText, usesMiles } from "../map/homeText.js";
import { kindGroup } from "../map/mapFilter.js";
import PlaceCard from "../place/PlaceCard";
import { SortRow } from "../rank/SortRanking";
import useHere from "../tonight/useHere";
import Everything from "./Everything";
import { Button, Choice, Icon, PageHead, Row, SegmentedControl } from "../ui";
import "./ListPage.css";

const LICENCE = <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>;

export default function ListPage() {
  const { album, states, outings, ranks, ready, canEdit, city, cityError, setChoosing, navigate, openPlace, actions, justTicked } = useApp();
  const { stamps: places, visits } = album, top = useRef(null);
  const [view, setView] = useState("list"), [show, setShow] = useState("all"), [kind, setKind] = useState(""), [asking, setAsking] = useState(false);
  // Only when location was already allowed on the map; the list never asks.
  const { here } = useHere(), [from, setFrom] = useState(null);
  const [target, clearTarget] = useHashTarget("list");
  useEffect(() => { setView("list"); setShow("all"); setKind(""); setAsking(false); setFrom(null); setUnfolded([]); }, [album.id]);
  // "#list/<place id>" opens that place's page.
  useEffect(() => {
    if (!target || !places.length) return;
    const place = places.find((p) => p.id === target);
    clearTarget();
    if (place) openPlace(place);
  }, [target, places]);

  const middle = useMemo(() => {
    const mid = (key) => places.map((p) => p[key]).sort((a, b) => a - b)[places.length >> 1];
    return places.length ? { lat: mid("lat"), lng: mid("lng") } : null;
  }, [places]);
  // The part you are in comes first. Set once, before you start reading, so
  // the lines never move under your finger as you walk.
  useEffect(() => { if (here && middle && !from && (top.current?.closest(".panel-scroll")?.scrollTop || 0) < 40 && distanceM(here, middle) < 40000) setFrom(here); }, [here, middle, from]);
  // The parts finished by the time the list opened stand folded after the others;
  // one you finish while it is open stays where you are reading.
  const folded = useMemo(() => (ready ? finishedParts(album.parts) : new Set()), [album.id, album.status, ready, places.length > 0]);
  const [unfolded, setUnfolded] = useState([]);
  const parts = useMemo(() => (places.length ? inOrder(album.parts, from || middle, folded) : []), [album.parts, from, middle, folded]);
  const spotOf = useMemo(() => {
    const { spot } = standings(ranks, outings), byId = new Map(outings.map((o) => [o.id, o]));
    return (place) => spot(byId.get(visits.get(place.id)?.outingId));
  }, [ranks, outings, visits]);
  const isDone = (place) => states.get(place.id) === "done";
  // Nothing is counted before the journal is read, or if it can't be.
  const done = visits.size, tab = done > 0 ? show : "all";
  const inTab = (place) => tab === "all" || isDone(place) === (tab === "been");
  // One kind at a time, with how many of what shows now it would leave.
  const counted = places.filter(inTab), shown = counted.filter((place) => !kind || place.set === kind);
  const kinds = [{ value: "", label: "Anything", count: counted.length }, ...SETS.filter((set) => places.some((p) => p.set === set.id)).map((set) => ({ value: set.id, label: set.name, count: counted.filter((p) => p.set === set.id).length }))];
  const showing = new Set(shown), parted = parts.map((part) => ({ ...part, shown: part.places.filter((p) => showing.has(p)) })).filter((part) => part.shown.length);
  const filter = kinds.length > 2 && <Button kind="text" className="list-filter" aria-expanded={asking} onClick={() => setAsking(!asking)}><Icon name="filter" size={18} />{kind ? kinds.find((k) => k.value === kind)?.label : "Filter"}</Button>;
  // Been to, but not on the list.
  const others = album.visitedElsewhere;
  const more = album.places.length > places.length, all = more && view === "all";
  // A list of sights sends you on for food only when there is more of it there.
  const food = more && album.places.some((place) => kindGroup(place.category) === "food" && !places.some((p) => p.id === place.id));
  const see = (next) => { setView(next); top.current?.closest(".panel-scroll")?.scrollTo({ top: 0 }); };
  // The button goes with the list it stands under: on from the page's name.
  const seeAll = () => { see("all"); requestAnimationFrame(() => top.current?.querySelector(".page-title")?.focus({ preventScroll: true })); };
  // Many places at once: offered first thing while there is none, then at the
  // foot; in the order the parts stand in here.
  const tickOff = () => actions.tickOff({ ...(from || middle), folded });
  // A part's heading goes to the map, with that part on it; a folded one opens.
  const heading = (part) => {
    const whole = part.done === part.places.length, tally = ready && <small className={whole ? "is-all" : ""}>{whole ? `All ${part.done}` : `${part.done} of ${part.places.length}`}</small>;
    if (!part.area) return <>{part.name}{tally}</>;
    if (folds(part)) return <button type="button" aria-expanded={isOpen(part)} onClick={() => setUnfolded((was) => (isOpen(part) ? was.filter((name) => name !== part.name) : [...was, part.name]))}><span>{part.name}</span>{tally}<Icon name={isOpen(part) ? "up" : "down"} size={18} /></button>;
    return <button type="button" title="Show on map" onClick={() => showOnMap(part)}><span>{part.name}</span>{tally}<Icon name="map" size={18} /></button>;
  };
  const folds = (part) => tab !== "been" && folded.has(part.name) && part.done === part.places.length, isOpen = (part) => !folds(part) || unfolded.includes(part.name);
  const showOnMap = (part) => navigate(targetHash("map", `part:${part.name}`));
  const miles = usesMiles(city, album.index), away = (place) => { const m = here && middle && distanceM(here, middle) < 40000 ? distanceM(here, place) : null; return m == null ? "" : awayText(m / 1000, miles); };

  return (
    <div ref={top}>
      <PageHead title={`Around ${city.name || album.name}`} />
      {album.status === "loading" && <p className="empty-line" role="status">Getting the list for {album.name}.</p>}
      {album.status === "error" && <div className="empty" role="alert"><p>{cityError || "This list didn't load."}</p><Button kind="plain" onClick={album.retry}>Try again</Button></div>}
      {album.status === "empty" && <div className="empty"><p>The map has no places to go in {album.name} yet. Pick a bigger town nearby.</p><Button kind="plain" onClick={() => setChoosing(true)}>Change city</Button></div>}
      {album.standIn && <div className="empty" role="alert"><p>The full list for {album.name} didn't load. This is a shorter one from the map.</p><Button kind="plain" onClick={album.retry}>Try again</Button></div>}
      {more && places.length > 0 && <SegmentedControl className="list-view" label="Which places" value={all ? "all" : "list"} onChange={see} options={[{ value: "list", label: `The ${places.length}` }, { value: "all", label: <>Everything <small>{count(album.places.length)}</small></> }]} />}
      {all && <Everything key={album.id} from={from || middle} away={away} />}
      {places.length > 0 && !all && <>
        {ready && <div className="list-progress">
          <p><b>{done === places.length ? `You have been to all ${done}` : `Been to ${done} of ${places.length}`}{others > 0 && <small> + {others} more</small>}</b>{filter}</p>
          <div className="progress" aria-hidden="true"><span style={{ width: `${(done / places.length) * 100}%` }} /></div>
        </div>}
        {!ready && filter}
        {done > 0 && <SegmentedControl tabs className="list-tabs" label="Show" value={tab} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "left", label: "To go" }, { value: "been", label: "Been" }]} />}
        {asking && <Choice label="Kind of place" options={kinds} value={kind} onChange={setKind} />}
        {!shown.length && <p className="empty-line">{tab === "been" ? "None of those yet." : "You have been to all of those."}</p>}
        {ready && !done && <Row className="list-ask" title="Been to some of these already?" trail={<Button kind="plain" disabled={!canEdit} onClick={tickOff}>Tick them off</Button>} />}
        {justTicked && <SortRow />}
        {parted.map((part, i) => (
          <section key={part.name || i} aria-label={part.name || undefined}>
            {part.name && <h2 className="group-title">{heading(part)}</h2>}
            {folds(part) && isOpen(part) && <Button kind="text" onClick={() => showOnMap(part)}><Icon name="map" size={18} />Show on map</Button>}
            {isOpen(part) && <ul className="spots">
              {part.shown.map((place) => <li key={place.id}><PlaceCard place={place} state={states.get(place.id)} spot={spotOf(place)} away={away(place)} onOpen={openPlace} /></li>)}
            </ul>}
          </section>
        ))}
        {done > 0 && done < places.length && <Button kind="text" className="list-tick" disabled={!canEdit} onClick={tickOff}>Tick off others you have been to</Button>}
        {more && <Button kind="plain" className="wide list-more" onClick={seeAll}>See all {count(album.places.length)} places<Icon name="forward" size={18} /></Button>}
        <p className="note">
          {album.source === "wikipedia" ? <>Picked from Wikipedia articles about {album.name}, by their volunteer writers, shortened, under {LICENCE}. It knows the sights better than the food{food && ", so look for that under Everything"}.</>
            : album.source === "wikidata" ? <>Sights from <a href="https://www.wikidata.org" target="_blank" rel="noreferrer">Wikidata</a>.{food && " For food, look under Everything."}</>
            : album.status === "ready" ? <>Picked from the <a href={places[0].sourceUrl} target="_blank" rel="noreferrer">Wikivoyage guide to {album.name}</a> by its volunteer writers, shortened, under {LICENCE}. Places close and move, so check before a long trip.</>
            : album.standIn ? <>These are nearby places on the map. Check details before going.</>
            : <>There is no written list for {album.name} here yet, so these come from the map. Check details before going.</>} Each photo's credit is on its place's page.
        </p>
      </>}
      <MapCredit className="note" />
    </div>
  );
}
