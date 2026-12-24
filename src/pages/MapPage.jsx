// The map, always there, with its controls along the top: the city, Tonight,
// and Map or List. At its foot the next place to go, or the one you pressed
// (App.jsx, as every other page over it).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import useHashTarget from "../app/useHashTarget";
import CityPanel from "../city/CityPanel";
import CityCoverage from "../city/CityCoverage";
import WorldMap from "../map/WorldMap";
import { NextDock } from "../map/Dock";
import { NO_FILTER, filterPlaces } from "../map/mapFilter.js";
import { nextWhy, shorten, usesMiles } from "../map/homeText.js";
import usePileFlow from "../pile/usePileFlow";
import { distance } from "../recommendations.js";
import TonightPanel from "../tonight/TonightPanel";
import { planBack, planFor, planFromPick, planOff, planToAsk, saveFromPick, sessionDate } from "../tonight/tonightModel";
import useHere from "../tonight/useHere";
import useTonight from "../tonight/useTonight";
import useTonightEvents from "../tonight/useTonightEvents";
import { albumView, nextStamps } from "../album/album.js";
import { inOrder } from "../album/districts.js";
import { likedSets } from "../album/ranks.js";
import MapCredit from "../album/MapCredit";
import { Icon, IconButton } from "../ui";
import useWide from "../ui/useWide.js";
import { normalizeName } from "../cityBoard.js";
import { beganAsSave } from "../saves.js";
import "./MapPage.css";

// What a focused place keeps clear of (px): the controls along the top, and on
// a wide screen the cards at the left.
const PAD_TOP = 96, PAD_LEFT = 444, NONE = [];
// Closer than this, "Search this area" is about what you see.
const AREA_ZOOM = 12;

export default function MapPage() {
  const app = useApp(), wide = useWide();
  const { page, navigate, toMap, openPlace, openPlaceRecord, choosing, setChoosing, album, places, placeById, states, city, cityId, cities, cityStatus, cityError, retryCity, saves, outings, ranks, ready, actions, canEdit, toast } = app;
  const { searchArea, areaStatus, areaMessage, photoStatus, retryPhotos } = app;
  const { pinned: selected, setPinned: setSelected, peekHeight } = app;
  const [pendingPick, setPendingPick] = useState(null), saving = useRef(false);
  const [viewport, setViewport] = useState(null);
  const [follow, setFollow] = useState(0), [asked, setAsked] = useState(false), [warmTo, setWarmTo] = useState(null);
  const [tonightOn, setTonightOn] = useState(""), [openId, setOpenId] = useState(null), [panelHeight, setPanelHeight] = useState(0), [dockHeight, setDockHeight] = useState(90);
  // "list": this city's list, with the rest as dots. "all": every place alike.
  // further: the city you came to search further out in, from its list.
  const [further, setFurther] = useState("");
  const [scope, setScope] = useState("list"), stamps = album.stamps, onList = scope === "list" && stamps.length > 0;
  const [filter, setFilter] = useState(NO_FILTER);
  // One part of town on its own (its name), from its heading on the list; other
  // pages show the whole list beside them. frame: places to bring into view once.
  const [partName, setPartName] = useState(""), [frame, setFrame] = useState(null), base = useRef(page);
  if (page !== "place") base.current = page;
  const part = (onList && base.current === "map" && album.parts.find((p) => p.area && p.name === partName)) || null;
  const { here, status: hereStatus, locate } = useHere();
  const closeTonight = () => { setTonightOn(""); setOpenId(null); };
  // Another city starts afresh; a wider ring of the same one keeps what you chose.
  const last = useRef({ cityId, list: album.id });
  useEffect(() => {
    const was = last.current;
    last.current = { cityId, list: album.id };
    if (was.cityId === cityId) return;
    setSelected(null); closeTonight(); setAsked(false); passOver([]); setPartName("");
    if (was.list !== album.id || album.id.startsWith("near:")) { setFilter(NO_FILTER); setScope("list"); }
  }, [cityId, album.id]);
  const [target, clearTarget] = useHashTarget("map");
  // "#map/<place id>" (from a list, or after a visit) lands on that place.
  useEffect(() => {
    // "#map/all": everything the city has, to look further out from.
    if (target === "all") { setSelected(null); setScope("all"); setFurther(cityId); clearTarget(); return; }
    if (!target || !placeById.size) return;
    // "#map/part:<name>": that part of town, once the list is there.
    if (target.startsWith("part:")) {
      if (album.status === "loading") return;
      const named = album.parts.find((p) => p.area && p.name === target.slice(5));
      if (named) showPart(named);
      clearTarget(); return;
    }
    const place = placeById.get(target);
    // The guide may be here before the list the place is on, or the sights beyond it.
    if (!place && (album.status === "loading" || cityStatus === "loading" || !album.settled)) return;
    if (place) goTo(place);
    clearTarget();
  }, [target, placeById, album.status, album.settled, cityStatus]);
  // Open on the middle of the list, close enough to tell its pins apart. Set
  // once per list, so swapping a place never moves the map.
  const cityCenter = city.center || { lat: 40.4406, lng: -79.9959 };
  const opening = useMemo(() => (album.status === "ready" ? albumView(stamps) : null), [album.id, album.status]);
  const center = opening?.center || cityCenter;
  const inCity = here && distance(here, center) <= (city.radiusKm || 10) + 15 ? here : null;
  const miles = useMemo(() => usesMiles(city, album.index), [city, album.index]);
  const pile = usePileFlow(here);
  const events = useTonightEvents({ center: inCity || center, radiusKm: inCity ? 8 : city.radiusKm || 10, places });
  // Tonight draws from the city's own list first, then from the rest of the map.
  const listed = useMemo(() => (stamps.length ? new Set(stamps.map((s) => s.id)) : null), [stamps]);
  const tonight = useTonight({ cityId, places, listed, placeById, saves, outings, ranks, ready, here: inCity, events, center, radiusKm: city.radiusKm || 10 });
  const planOf = (pick) => planFor(pick, outings, { places, placeById });
  // An event often names its venue without saying which place that is.
  const drawnFor = (pick) => {
    if (pick.place || pick.save?.place) return pick.place || pick.save.place;
    const venue = normalizeName(pick.event?.venueName || ""), named = venue ? places.filter((p) => normalizeName(p.name) === venue) : [];
    return named.length === 1 ? named[0] : null;
  };
  // Open in the city it was opened in: in the next one the map would take the
  // old city for the view to glide back to.
  const tonightOpen = tonightOn === cityId && page === "map" && !selected && places.length > 0;
  const openPick = tonightOpen ? tonight.picks.find((p) => p.id === openId) : null;
  // While it is open its three are the pins, named, and all else is dots.
  const pickIds = tonightOpen ? tonight.picks.map((p) => drawnFor(p)?.id).filter(Boolean) : null, pickKey = pickIds?.join();

  // The list stands out; everything else in the city is a dot until you are close.
  // Until the list has come, or failed to, there is no saying which those are, so
  // nothing is drawn and nothing is said about the rest.
  const settled = album.status !== "loading";
  const front = useMemo(() => (pickIds ? new Set(pickIds) : onList ? new Set((part?.places || stamps).map((s) => s.id)) : null), [pickKey, onList, part, stamps]);
  // With one part on, what you have been to elsewhere is a dot like the rest.
  const marks = useMemo(() => (part && !pickIds ? new Map([...states].filter(([id]) => front.has(id) || id === selected?.id)) : states), [part, states, front, selected?.id]);
  const shown = useMemo(() => (onList || tonightOpen ? places : filterPlaces(places, states, filter)), [onList, tonightOpen, places, states, filter]);
  // The next ones, best first; "Another" passes over the first for now, and
  // over the reason it was given. With one part on, the ones in it.
  const [passed, passOver] = useState([]);
  const all = useMemo(() => nextStamps(stamps, states, { here: inCity, liked: likedSets(outings), parts: album.parts }), [stamps, states, inCity, outings, album.parts]);
  const next = part ? all.filter((row) => part.places.some((p) => p.id === row.stamp.id)).map((row) => ({ ...row, part: "" })) : all;
  const upNext = next.find((row) => !passed.some((was) => was.id === row.stamp.id)) || next[0];
  const why = upNext ? nextWhy(upNext, { stamps, visits: album.visits, miles, said: passed.map((was) => was.why) }) : "";
  const pass = () => passOver((was) => (next.every((row) => row === upNext || was.some((w) => w.id === row.stamp.id)) ? [] : [...was, { id: upNext.stamp.id, why }]));
  // Before that, once: did last night's plan happen?
  const ask = useMemo(() => planToAsk(outings, { now: tonight.now, asked: tonight.asked, places, placeById }), [outings, sessionDate(tonight.now), tonight.asked, places]);

  const tonightSpots = tonightOpen ? tonight.picks.map((p) => p.spot).filter(Boolean) : [];
  const footHeight = selected ? peekHeight : dockHeight, padBottom = wide ? 32 : tonightOpen ? panelHeight : footHeight;
  const focus = page === "place" ? (wide && Number.isFinite(openPlaceRecord?.lat) ? { lat: openPlaceRecord.lat, lng: openPlaceRecord.lng, key: `page-${openPlaceRecord.id}` } : null)
    : selected ? { lat: selected.lat, lng: selected.lng, key: `place-${selected.id}@${wide ? 0 : Math.round(footHeight / 40)}` }
    : openPick?.spot ? { lat: openPick.spot.lat, lng: openPick.spot.lng, back: true, key: `${openPick.id}@${Math.round(panelHeight / 40)}` }
    : tonightOpen && panelHeight && tonightSpots.length ? { points: tonightSpots, back: true, key: `tonight-${tonightSpots.map((s) => s.lat).join()}@${Math.round(panelHeight / 40)}` }
    : follow && inCity ? { lat: inCity.lat, lng: inCity.lng, key: `here-${follow}` }
    : frame && page === "map" ? { points: frame, key: `frame-${frame[0].id}-${frame.length}@${Math.round(padBottom / 40)}` } : null;

  // One camera move to you per press of "Find me", then the map is yours.
  useEffect(() => {
    if (!follow || !inCity) return;
    const timer = setTimeout(() => setFollow(0), 100);
    return () => clearTimeout(timer);
  }, [follow, inCity]);

  // As with a part of town, once the card under it has its height.
  useEffect(() => {
    if (!frame || page !== "map") return;
    const timer = setTimeout(() => setFrame(null), 300);
    return () => clearTimeout(timer);
  }, [frame, page]);

  // What "Find me" had to say goes after a while, or with the page.
  useEffect(() => {
    if (page !== "map") { setAsked(false); return; }
    if (!asked || hereStatus === "asking" || hereStatus === "off") return;
    const timer = setTimeout(() => setAsked(false), 6000);
    return () => clearTimeout(timer);
  }, [page, asked, hereStatus]);

  // Going to another page puts Tonight away.
  useEffect(() => { if (page !== "map") closeTonight(); }, [page]);

  // Escape closes Tonight (anything over the map closes first).
  useEffect(() => {
    const key = (event) => {
      if (event.key !== "Escape" || page !== "map" || document.querySelector(".sheet-layer:not([inert]), [role=dialog]")) return;
      if (tonightOpen) closeTonight();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [tonightOpen, page]);

  function showPart({ name, places }) { setSelected(null); closeTonight(); setScope("list"); setPartName(name); passOver([]); setFrame(places); }
  // Back to the whole list, and to where it is thickest, as the map opened. The
  // chip goes with it: whoever was on it is left on the city's name.
  function showAll() { if (document.activeElement?.matches(".home-part")) document.querySelector(".home-city")?.focus({ preventScroll: true }); setPartName(""); passOver([]); if (opening) setFrame(stamps.filter((s) => distance(opening.center, s) <= opening.reach)); }

  function pickPlace(place) {
    setSelected(place);
    if (!place) return;
    closeTonight();
    showOnMap(place);
  }
  // One you came to by name may be in another part of town than the one that is on.
  function goTo(place) { if (!album.parts.find((p) => p.name === partName)?.places.some((p) => p.id === place.id)) setPartName(""); pickPlace(place); }
  // One the filter hides needs the map to show it, also when you came to it
  // from another place's page.
  function showOnMap(place) { if (!filterPlaces([place], states, filter).length) setFilter(NO_FILTER); }
  useEffect(() => { if (selected) showOnMap(selected); }, [selected?.id]);

  // With a page open, a pin opens in its place on a wide screen; on a phone the
  // strip of map above it is the way back.
  function pressMap(place) {
    const pick = place && pickIds ? tonight.picks.find((p) => drawnFor(p)?.id === place.id) : null;
    if (pick) setOpenId(pick.id);
    else if (page === "map") pickPlace(place);
    else if (!wide) toMap();
    else if (place) openPlace(place);
  }

  // Tonight's picks are a snapshot; planFromPick re-reads the save, so one
  // done or deleted elsewhere since is never overwritten. A "Not tonight" still
  // on the screen would read as said of this one.
  async function go(pick) {
    if (saving.current || !canEdit) return;
    saving.current = true; setPendingPick({ id: pick.id, action: "plan" }); toast(null);
    try {
      const plan = planFromPick(pick, { outings: app.journal.libraryRef.current.outings, now: new Date(), places, placeById });
      if (!plan) { toast("No longer saved"); return; }
      await actions.put(plan);
    } catch (error) { toast(error.message); }
    finally { saving.current = false; setPendingPick(null); }
  }

  async function savePick(pick) {
    if (saving.current || !canEdit) return;
    saving.current = true; setPendingPick({ id: pick.id, action: "save" }); toast(null);
    try {
      const record = saveFromPick(pick, { outings: app.journal.libraryRef.current.outings, places, placeById });
      if (record) await actions.put(record);
    } catch (error) { toast(error.message); }
    finally { saving.current = false; setPendingPick(null); }
  }

  // "Not tonight" takes it off tonight's plan too. Undo puts both back.
  async function refuse(pick) {
    if (saving.current) return;
    const plan = planOf(pick), off = canEdit && plan?.planDate === sessionDate(tonight.now) ? plan : null, { journal } = app;
    if (off) {
      saving.current = true; setPendingPick({ id: pick.id, action: "off" });
      try {
        await journal.commit(planOff(journal.libraryRef.current.outings, off));
        if (!beganAsSave(off)) await journal.dropDrafts(off);
      } catch (error) { journal.setStorageError(error.message); return; }
      finally { saving.current = false; setPendingPick(null); }
    }
    tonight.refuse(pick); setOpenId(null);
    toast("Not tonight", { action: { label: "Undo", run: async () => { if (!off || await actions.put(planBack(off))) tonight.restore(pick); } } });
  }

  const name = city.name || album.name, cityReady = cityStatus === "ready";
  const areaButton = settled && !onList && city.nearby && viewport && viewport.zoom >= AREA_ZOOM && (areaStatus === "loading" || !(city.areas || []).some((area) => distance(area.center, viewport) < 1));
  // The button waits for a view it can search; coming here for it, you are told.
  const areaNote = further === cityId && settled && !onList && city.nearby && viewport && !areaButton && areaStatus === "idle" ? `${viewport.zoom < AREA_ZOOM ? "Zoom in" : "Move the map"} to search another area.` : "";
  const findNote = !asked ? "" : hereStatus === "denied" ? "Location is blocked for this site." : hereStatus === "asking" ? "Finding you" : hereStatus === "error" ? "Couldn't find you. Try again." : here && !inCity ? `You are not in ${name}.` : "";
  function openCities() { setChoosing(true); setWarmTo(cities.filter((c) => c.id !== cityId && !c.nearby).map((c) => c.center)); }

  // The card at the foot, when no place is pressed.
  function nextCard() {
    // One you had been to before has no "I went" on its card: straight to the visit.
    if (ask) return { place: ask.place, eyebrow: "Yesterday's plan", title: `Did you make it to ${shorten(ask.place.name, 40)}?`, run: () => { tonight.answer(ask.plan.id); if (states.get(ask.place.id) === "done") actions.visit(ask.plan); else pickPlace(ask.place); },
      onAnother: () => { tonight.answer(ask.plan.id); passOver((was) => [...was, { id: ask.place.id }]); } };
    if (upNext) return { place: upNext.stamp, eyebrow: "Up next", title: upNext.stamp.name, detail: why, run: () => pickPlace(upNext.stamp), onAnother: next.length > 1 ? pass : null };
    if (part && all.length) {
      const [on] = inOrder(album.parts.filter((p) => p.area && p.done < p.places.length), part.at);
      return { title: `All ${part.done} done in ${part.within}`, detail: on ? `Next: ${on.short}, ${on.places.length - on.done} left` : `See the rest of the ${name} list`, run: () => (on ? showPart(on) : showAll()) };
    }
    if (stamps.length) return { title: `All ${stamps.length} done`, detail: `You have been everywhere on the ${name} list. Pick another city.`, run: openCities };
    // The places around can fail while the list is still on its way.
    const loading = { title: name, detail: "Loading the list" };
    if (album.status === "loading") return loading;
    if (album.status === "error" || cityStatus === "error") return { title: "Try again", detail: `The ${name} list didn't load.`, run: album.retry };
    if (!cityReady) return loading;
    return { title: "Pick another city", detail: `Nothing is mapped in ${name} yet.`, run: openCities };
  }

  const total = ready && stamps.length ? `${album.visits.size} of ${stamps.length}` : "", listing = page === "list";
  return (
    <div className="home" style={{ "--foot": `${padBottom}px` }}>
      <WorldMap places={settled ? shown : NONE} front={front} states={marks} loading={!settled || (cityStatus === "loading" && !shown.length)} cityId={cityId} center={center} zoom={further === cityId ? Math.max(opening?.zoom || 0, AREA_ZOOM + 0.5) : opening?.zoom} here={inCity} onViewport={setViewport} warmTo={warmTo} focus={focus} padTop={PAD_TOP} padBottom={padBottom} padLeft={wide ? PAD_LEFT : 0}
        selectedIds={pickIds || [page === "place" ? openPlaceRecord?.id : page === "map" ? selected?.id : null].filter(Boolean)} alone={!!pickIds}
        onSelect={pressMap} />

      <div className="home-top">
        <button type="button" className="home-chip home-city" aria-haspopup="dialog" aria-label={`${name}${total && `, ${total}`}. Change city or what the map shows`} onClick={openCities}>
          <span>{name}</span>{total && <small>{total}</small>}<Icon name="down" size={16} />
        </button>
        <button type="button" className="home-chip home-tonight" aria-pressed={tonightOpen} disabled={!places.length} onClick={() => { if (tonightOpen) { closeTonight(); return; } setSelected(null); tonight.refresh(); setTonightOn(cityId); if (page !== "map") navigate("map"); }}>Tonight</button>
        <div className="home-switch" role="group" aria-label="View">
          <button type="button" aria-label="Map" title="Map" aria-pressed={page === "map"} onClick={toMap}><Icon name="map" size={20} /></button>
          <button type="button" className="home-list" aria-label="List" title="List" aria-pressed={listing} onClick={() => navigate("list")}><Icon name="list" size={20} /></button>
        </div>
      </div>
      {page === "map" && !(wide && (tonightOpen || selected)) && <div className="home-notes">
        {part && !tonightOpen && <button type="button" className="home-chip home-part" aria-label={`${part.name}, ${part.done} of ${part.places.length}. Show all of ${name}`} title={`Show all of ${name}`} onClick={showAll}><span>{part.name}</span><small>{part.done} of {part.places.length}</small><Icon name="close" size={16} /></button>}
        {areaButton && <button type="button" className="home-chip home-area" disabled={areaStatus === "loading" || !cityReady} onClick={() => searchArea({ lat: viewport.lat, lng: viewport.lng })}>{areaStatus === "loading" ? "Downloading" : "Search this area"}</button>}
        {areaNote && <p role="status">{areaNote}</p>}
        {findNote && <p role="status">{findNote}</p>}
        {settled && !onList && <CityCoverage city={city} status={cityStatus} error={cityError} retry={retryCity} miles={miles} />}
        {city.nearby && areaMessage && <p role={areaStatus === "error" ? "alert" : "status"}>{areaMessage}</p>}
        {settled && !onList && city.nearby && photoStatus === "loading" && <p role="status">Finding photos</p>}
        {settled && !onList && city.nearby && (photoStatus === "unavailable" || photoStatus === "partial") && <p>Some photos didn't load.<button type="button" onClick={retryPhotos}>Try again</button></p>}
      </div>}

      {page === "map" && !tonightOpen && <div className="home-tools">
        <IconButton icon="locate" label="Find me" disabled={hereStatus === "denied"} onClick={() => { setSelected(null); locate(); setAsked(true); setFollow((n) => n + 1); }} />
        <IconButton icon="plus" label="Add a place" disabled={!canEdit} onClick={() => pile.open({ type: "add" })} />
      </div>}
      {(wide || page === "map") && <MapCredit className="home-credit" />}

      {page === "map" && (tonightOpen ? (
        <TonightPanel key={cityId} tonight={tonight} openId={openId} setOpenId={setOpenId} onClose={closeTonight} miles={miles}
          placeOf={drawnFor} planOf={planOf} canEdit={canEdit} states={states} pendingPick={pendingPick} onSave={savePick} onRefuse={refuse} onHeight={setPanelHeight}
          onGo={go} onDone={(plan) => actions.visit(plan)} />
      ) : !selected && <NextDock {...nextCard()} onHeight={setDockHeight} />)}

      {choosing && <CityPanel onClose={() => setChoosing(false)} {...(page === "map" && { scope, setScope: (value) => { setScope(value); setSelected(null); }, filter, setFilter, onPlace: goTo })} />}
      {pile.element}
    </div>
  );
}
