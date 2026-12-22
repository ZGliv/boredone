// Home: the map, full screen. On it, words on lines: the city's name (opens
// the city panel), Tonight, Find me, Add a place. At its foot one place, the
// next to go to or the pin you pressed, then the ways to your list and to you.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import useHashTarget from "../app/useHashTarget";
import CityPanel from "../city/CityPanel";
import CityCoverage from "../city/CityCoverage";
import { placeLine } from "../city/placeText";
import WorldMap from "../map/WorldMap";
import { NO_FILTER, filterPlaces, showing } from "../map/mapFilter.js";
import { awayText, longestWord, nextWhy, usesMiles } from "../map/homeText.js";
import usePileFlow from "../pile/usePileFlow";
import { tonightDate } from "../pile/pile";
import { distance } from "../recommendations.js";
import { shortDay } from "../done/boardView";
import Shape from "../shapes/Shape";
import TonightPanel from "../tonight/TonightPanel";
import { planFor, planFromPick, saveFromPick } from "../tonight/tonightModel";
import useHere from "../tonight/useHere";
import useTonight from "../tonight/useTonight";
import useTonightEvents from "../tonight/useTonightEvents";
import { albumView, nextStamps } from "../album/album.js";
import { cityOfVisit, openVisits } from "../album/cities.js";
import { likedSets, ordinal, standings } from "../album/ranks.js";
import MapCredit from "../album/MapCredit";
import { Word, useToastHere } from "../ui";
import { matchVisits, normalizeName } from "../cityBoard.js";
import { isVenue } from "../venues.js";
import "./MapPage.css";

// What a focused place keeps clear of (px): the city's name plus a pin's own
// photo above its point.
const PAD_TOP = 170;

export default function MapPage() {
  const app = useApp();
  const { page, navigate, openPlace, album, places, placeById, states, city, cityId, cities, cityStatus, cityError, retryCity, saves, done, outings, ranks, ready, actions, canEdit, toast } = app;
  const { searchArea, areaStatus, areaMessage, photoStatus, retryPhotos } = app;
  const [selected, setSelected] = useState(null);
  const [pendingPick, setPendingPick] = useState(null), saving = useRef(false);
  const [viewport, setViewport] = useState(null);
  // Kept in step with the city's places; let go of once it is not one of them
  // (swapped out).
  useEffect(() => { if (placeById.size) setSelected((current) => (current && placeById.get(current.id)) || null); }, [placeById]);
  const [follow, setFollow] = useState(0), [asked, setAsked] = useState(false), [warmTo, setWarmTo] = useState(null);
  const [tonightOn, setTonightOn] = useState(false), [openId, setOpenId] = useState(null), [panelHeight, setPanelHeight] = useState(0), [footHeight, setFootHeight] = useState(224);
  // "list": only the places on this city's list. "all": every mapped place.
  const [scope, setScope] = useState("list"), stamps = album.stamps, onList = scope === "list" && stamps.length > 0;
  const [filter, setFilter] = useState(NO_FILTER), [choosing, setChoosing] = useState(false);
  const { here, status: hereStatus, locate } = useHere();
  const closeTonight = () => { setTonightOn(false); setOpenId(null); };
  // Another city starts afresh; a wider ring of the same one keeps what you chose.
  const last = useRef({ cityId, list: album.id });
  useEffect(() => {
    const was = last.current;
    last.current = { cityId, list: album.id };
    if (was.cityId === cityId) return;
    setSelected(null); closeTonight(); setAsked(false); setPassed([]);
    if (was.list !== album.id || album.id.startsWith("near:")) { setFilter(NO_FILTER); setScope("list"); }
  }, [cityId, album.id]);
  // A page over the map closes what was open on it.
  useEffect(() => { if (page !== "map") setChoosing(false); }, [page]);
  const [target, clearTarget] = useHashTarget("map");
  // "#map/<place id>" (from a list, or after a visit) lands on that place.
  useEffect(() => {
    if (!target || !placeById.size) return;
    const place = placeById.get(target);
    // The guide may be here before the list the place is on.
    if (!place && (album.status === "loading" || cityStatus === "loading")) return;
    if (place) pickPlace(place);
    clearTarget();
  }, [target, placeById, album.status, cityStatus]);
  // Open on the middle of the list, close enough to tell its pins apart. Set
  // once per list, so swapping a place never moves the map.
  const cityCenter = city.center || { lat: 40.4406, lng: -79.9959 };
  const opening = useMemo(() => (album.status === "ready" ? albumView(stamps) : null), [album.id, album.status]);
  const center = opening?.center || cityCenter;
  const inCity = here && distance(here, center) <= (city.radiusKm || 10) + 15 ? here : null;
  const miles = useMemo(() => usesMiles(city, album.index), [city, album.index]);
  const pile = usePileFlow(here);
  const events = useTonightEvents({ center: inCity || center, radiusKm: inCity ? 8 : city.radiusKm || 10, places });
  // Tonight draws from the city's own list, not from every mapped doorway.
  const venues = useMemo(() => { const own = stamps.filter(isVenue); return own.length >= 8 ? own : places; }, [stamps, places]);
  const tonight = useTonight({ cityId, places: venues, placeById, saves, outings, ready, here: inCity, events, center, radiusKm: city.radiusKm || 10 });
  const planOf = (pick) => planFor(pick, outings, { places, placeById });
  // An event often names its venue without saying which place that is.
  const drawnFor = (pick) => {
    if (pick.place || pick.save?.place) return pick.place || pick.save.place;
    const venue = normalizeName(pick.event?.venueName || ""), named = venue ? places.filter((p) => normalizeName(p.name) === venue) : [];
    return named.length === 1 ? named[0] : null;
  };
  const tonightOpen = tonightOn && !selected && places.length > 0;
  const openPick = tonightOpen ? tonight.picks.find((p) => p.id === openId) : null;

  const shown = useMemo(() => (onList ? stamps : filterPlaces(places, states, filter)), [onList, stamps, places, states, filter]);
  // The next ones, best first; "Another" passes over the first for now.
  const [passed, setPassed] = useState([]);
  const next = useMemo(() => nextStamps(stamps, states, { here: inCity, liked: likedSets(outings) }), [stamps, states, inCity, outings]);
  const upNext = next.find((row) => !passed.includes(row.stamp.id)) || next[0];
  const pass = () => setPassed((was) => (was.length + 1 >= next.length ? [] : [...was, upNext.stamp.id]));

  const padBottom = tonightOpen ? panelHeight : footHeight;
  const focus = selected ? { lat: selected.lat, lng: selected.lng, key: `place-${selected.id}` }
    : openPick?.spot ? { lat: openPick.spot.lat, lng: openPick.spot.lng, key: `${openPick.id}@${Math.round(panelHeight / 40)}` }
    : follow && inCity ? { lat: inCity.lat, lng: inCity.lng, key: `here-${follow}` } : null;

  // One camera move to you per press of "Find me", then the map is yours.
  useEffect(() => {
    if (!follow || !inCity) return;
    const timer = setTimeout(() => setFollow(0), 100);
    return () => clearTimeout(timer);
  }, [follow, inCity]);

  // Escape closes Tonight, or lets go of the pin (anything over the map closes first).
  useEffect(() => {
    const key = (event) => {
      if (event.key !== "Escape" || page !== "map" || document.querySelector(".sheet-layer, [role=dialog]")) return;
      if (tonightOpen) closeTonight(); else setSelected(null);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [tonightOpen, page]);

  // A place off the list, or one the filter hides, needs the map to show it.
  function pickPlace(place) {
    setSelected(place);
    if (!place) return;
    closeTonight();
    if (!place.number) setScope("all");
    if (!filterPlaces([place], states, filter).length) setFilter(NO_FILTER);
  }

  // Tonight's picks are a snapshot; planFromPick re-reads the save, so one
  // done or deleted elsewhere since is never overwritten.
  async function go(pick) {
    if (saving.current || !canEdit) return;
    saving.current = true; setPendingPick({ id: pick.id, action: "plan" });
    try {
      const plan = planFromPick(pick, { outings: app.journal.libraryRef.current.outings, now: new Date(), places, placeById });
      if (!plan) { toast("No longer saved"); return; }
      await actions.put(plan);
    } catch (error) { toast(error.message); }
    finally { saving.current = false; setPendingPick(null); }
  }

  async function savePick(pick) {
    if (saving.current || !canEdit) return;
    saving.current = true; setPendingPick({ id: pick.id, action: "save" });
    try {
      const record = saveFromPick(pick, { outings: app.journal.libraryRef.current.outings, places, placeById });
      if (record) await actions.put(record);
    } catch (error) { toast(error.message); }
    finally { saving.current = false; setPendingPick(null); }
  }

  const name = city.name || album.name, end = name.lastIndexOf(" ") + 1, cityReady = cityStatus === "ready";
  const areaButton = !onList && city.nearby && viewport && viewport.zoom >= 12 && (areaStatus === "loading" || !(city.areas || []).some((area) => distance(area.center, viewport) < 1));
  const findNote = hereStatus === "denied" ? "Location is blocked" : !asked ? "" : hereStatus === "asking" ? "Looking" : hereStatus === "error" ? "Not found, try again" : here && !inCity ? `You are not in ${name}` : "";

  // "Been, 4th": where it stands among the places like it.
  function beenText(place) {
    const visit = outings.find((o) => o.id === album.visits.get(place.id)?.outingId) || done.find((o) => matchVisits([place], [o]).size), spot = standings(ranks, outings).spot(visit);
    return spot ? `Been, ${ordinal(spot.rank)}` : "Been";
  }
  // The one place in the band.
  function band() {
    if (selected) {
      const state = states.get(selected.id), away = inCity ? `${awayText(distance(inCity, selected), miles)} away` : "";
      const plan = state === "planned" ? planFor({ place: selected }, outings, { places, placeById }) : null;
      const planned = plan?.planDate === tonightDate() ? "On tonight's plan" : plan?.planDate ? `Planned ${shortDay(plan.planDate)}` : "Planned";
      const fact = state === "done" ? beenText(selected) : [state === "planned" ? planned : state ? "Saved" : placeLine(selected), away].filter(Boolean).join(", ");
      return { place: selected, title: selected.name, detail: fact, run: () => openPlace(selected) };
    }
    if (upNext) return { place: upNext.stamp, title: upNext.stamp.name, detail: nextWhy(upNext, { stamps, visits: album.visits, miles }), run: () => openPlace(upNext.stamp), another: next.length > 1 };
    if (stamps.length) return { title: `All ${stamps.length} done`, detail: `You have been everywhere on the ${name} list. Pick another city.`, run: openCities };
    if (album.status === "error" || cityStatus === "error") return { title: "Try again", detail: `The ${name} list didn't load.`, run: album.retry };
    if (album.status === "loading" || !cityReady) return { title: name, detail: "Loading the list" };
    return { title: "Pick another city", detail: `Nothing is mapped in ${name} yet.`, run: openCities };
  }
  function openCities() { setChoosing(true); setWarmTo(cities.filter((c) => c.id !== cityId && !c.nearby).map((c) => c.center)); }

  // Places you have been, newest first, then the next ones, for the row under "List".
  const run = useMemo(() => {
    const when = new Map(outings.map((o) => [o.id, o.createdAt || ""]));
    const day = (place) => { const visit = album.visits.get(place.id); return `${visit.visitDate}${when.get(visit.outingId) || ""}`; };
    return [...stamps.filter((s) => album.visits.has(s.id)).sort((a, b) => day(b).localeCompare(day(a))), ...next.map((row) => row.stamp)].slice(0, 12);
  }, [stamps, album.visits, next, outings]);
  const cityCount = useMemo(() => {
    const mine = openVisits(album, done);
    return new Set(done.map((o) => (mine.has(o.id) ? album : cityOfVisit(o, album.index, cities))?.id).filter(Boolean)).size;
  }, [done, album.id, album.index, album.stamps, cities]);

  // A place typed by hand has no spot, so no city: then the visits are counted.
  // Nothing is said of visits before the journal is read, or if it can't be.
  const been = cityCount ? `${cityCount} ${cityCount === 1 ? "city" : "cities"}` : done.length ? `${done.length} ${done.length === 1 ? "visit" : "visits"}` : ready ? "No visits yet" : "";

  // News is said in the band while it shows: beside the place it is about
  // ("Been, 1st. 4 of 50 in Pittsburgh"), else in the band by itself.
  const news = useToastHere(page === "map" && !tonightOpen && !choosing && !pile.isOpen);
  const now = news && !news.adds ? { title: news.text } : band();
  const said = news?.adds ? [now.detail, news.text].filter(Boolean).join(". ") : now.detail;
  return (
    <div className="home" style={{ "--foot": `${padBottom}px` }}>
      <WorldMap places={shown} states={states} loading={cityStatus === "loading" && !shown.length} cityId={cityId} center={center} zoom={opening?.zoom} here={inCity} onViewport={setViewport} warmTo={warmTo} focus={focus} padTop={PAD_TOP} padBottom={padBottom}
        selectedId={selected?.id || openPick?.place?.id || null}
        onSelect={pickPlace} />

      <div className="home-top">
        <Word side="left" className={`home-city${name.length > 20 ? " is-longer" : name.length > 11 ? " is-long" : ""}`} aria-haspopup="dialog" aria-label={`${name}, change city or what the map shows`} onClick={openCities}
          sub={onList || !shown.length && !places.length ? "" : showing(shown.length, filter)}>
          {name.slice(0, end)}<span className={end && name.length - end < 15 ? "home-city-end" : undefined}>{name.slice(end)}<svg width="14" height="9" viewBox="0 0 14 9" aria-hidden="true"><path d="M0 0H14L7 9Z" /></svg></span>
        </Word>
        {!tonightOpen && <Word side="right" disabled={!places.length} onClick={() => { setSelected(null); setTonightOn(true); }}>Tonight</Word>}
      </div>
      <div className="home-notes">
        {!onList && <CityCoverage city={city} status={cityStatus} error={cityError} retry={retryCity} miles={miles} />}
        {city.nearby && areaMessage && <p role={areaStatus === "error" ? "alert" : "status"}>{areaMessage}</p>}
        {!onList && city.nearby && photoStatus === "loading" && <p role="status">Finding photos</p>}
        {!onList && city.nearby && (photoStatus === "unavailable" || photoStatus === "partial") && <p>Some photos didn't load.<button type="button" onClick={retryPhotos}>Try again</button></p>}
      </div>

      {tonightOpen ? (
        <TonightPanel key={cityId} tonight={tonight} openId={openId} setOpenId={setOpenId} onClose={closeTonight} miles={miles}
          placeOf={drawnFor} planOf={planOf} canEdit={canEdit} states={states} pendingPick={pendingPick} onSave={savePick} onHeight={setPanelHeight}
          onGo={go} onDone={(plan) => actions.visit(plan)} />
      ) : <Foot onHeight={setFootHeight}>
        {areaButton && <Word side="left" className="home-area" disabled={areaStatus === "loading" || !cityReady} onClick={() => searchArea({ lat: viewport.lat, lng: viewport.lng })}>{areaStatus === "loading" ? "Downloading" : "Search this area"}</Word>}
        <div className="home-words">
          <Word side="left" sub={findNote} disabled={hereStatus === "denied"} onClick={() => { locate(); setAsked(true); setFollow((n) => n + 1); }}>Find me</Word>
          <Word side="right" disabled={!canEdit} onClick={() => pile.open({ type: "add" })}>Add a place</Word>
        </div>
        <div className={`home-band${now.place ? "" : " is-plain"}`}>
          <button type="button" className="home-band-go" disabled={!now.run} onClick={now.run} aria-live="polite">
            {now.place && <Shape key={now.place.id} place={now.place} size={72} />}
            <span><span className={`set${now.title.length > 22 ? " is-long" : ""}`} style={{ "--letters": longestWord(now.title) }}>{now.title}</span>{said && <span className="home-why">{said}</span>}</span>
          </button>
          {news?.action ? <Word side="right" onClick={news.action.run}>{news.action.label}</Word> : now.another && <Word side="right" aria-label="Another place to go next" onClick={pass}>Another</Word>}
        </div>
        <div className="home-ways">
          <button type="button" className="home-list" onClick={() => navigate("list")}>
            <span className="home-way"><span className="set">List</span>{ready && stamps.length > 0 && <span className="t-tab">{album.visits.size} of {stamps.length}</span>}</span>
            <span className="home-run">{run.map((place) => <Shape key={place.id} place={place} state={states.get(place.id)} size={32} />)}</span>
          </button>
          <button type="button" className="home-you" onClick={() => navigate("you")}>
            <span className="home-way"><span className="set">You</span></span>
            <span>{been}</span>
          </button>
        </div>
      </Foot>}
      <MapCredit className="home-credit" />

      {choosing && <CityPanel onClose={() => setChoosing(false)} scope={scope} setScope={(value) => { setScope(value); setSelected(null); }} filter={filter} setFilter={setFilter} onPlace={pickPlace} />}
      {pile.element}
    </div>
  );
}

// The foot tells the map how much of it is covered.
function Foot({ onHeight, children }) {
  const watch = useRef(null);
  const root = useCallback((el) => {
    watch.current?.disconnect();
    if (!el) return;
    watch.current = new ResizeObserver(() => onHeight(el.offsetHeight));
    watch.current.observe(el);
  }, [onHeight]);
  return <div ref={root} className="home-foot">{children}</div>;
}
