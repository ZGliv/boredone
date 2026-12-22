// MapPage — owner: builder A (with src/map/ and src/tonight/).
//
// Contract: takes no props; reads everything from useApp() (src/app/AppContext.js).
// Owner's rules here: the map opens with nothing selected; no numbered
// clusters; no carousels; sheets dismiss by swiping down; no +/- buttons or
// permanent info icon.
// Layout: the map is full-bleed under everything. Floating on top: a row of
// search (the city, or the selected place) and Tonight, then your list or
// everything; round glass
// controls bottom-left; the one green action (save a place) bottom-right;
// and a sheet whose closed line is the count, opening to the places in view.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { directions } from "../app/routes";
import { validArticleUrl } from "../city/worldImagery";
import useHashTarget from "../app/useHashTarget";
import { CitySearch } from "../city/CitySwitcher";
import CityCoverage from "../city/CityCoverage";
import { photoCredit } from "../city/placePhotos";
import { distanceText, placeLine } from "../city/placeText";
import WorldMap from "../map/WorldMap";
import MapFilterSheet from "../map/MapFilterSheet";
import MapList from "../map/MapList";
import { NO_FILTER, countLine, filterPlaces, isFiltered, placesInView } from "../map/mapFilter.js";
import usePileFlow from "../pile/usePileFlow";
import { distance } from "../recommendations.js";
import { makeSave } from "../saves";
import TonightPanel from "../tonight/TonightPanel";
import { shortDay } from "../done/boardView";
import { fromLine, tonightDate } from "../pile/pile";
import { planFor, planFromPick, saveForPlace, saveFromPick } from "../tonight/tonightModel";
import useHere from "../tonight/useHere";
import useTonight from "../tonight/useTonight";
import useTonightEvents from "../tonight/useTonightEvents";
import { albumView } from "../album/album.js";
import { Button, Icon, SegmentedControl, Sheet, kindIcon } from "../ui";
import { isVenue } from "../venues.js";
import "./MapPage.css";

// Rough heights (px) the map keeps a focused place clear of: the place sheet
// (with or without a photo) and the closed list, each over the tab bar.
const SHEET_PAD = { photo: 540, plain: 370, list: 150 };

export default function MapPage() {
  const app = useApp();
  const { album, places, placeById, states, city, cityId, cities, setCityId, cityStatus, cityError, retryCity, saves, outings, ready, actions, canEdit, toast } = app;
  const [selected, setSelected] = useState(null);
  const [pendingPick, setPendingPick] = useState(null), saving = useRef(false);
  const [viewport,setViewport]=useState(null);
  useEffect(()=>setSelected(current=>current?(placeById.get(current.id)||current):null),[placeById]);
  const {searchArea,areaStatus,areaMessage,photoStatus,retryPhotos}=app;
  const [follow, setFollow] = useState(0), [warmTo, setWarmTo] = useState(null);
  const [mode, setMode] = useState("peek"), [openId, setOpenId] = useState(null), [panelHeight, setPanelHeight] = useState(0);
  // "list": only the stamps of this city's album. "all": every mapped place.
  const [scope, setScope] = useState("list"), stamps = album.stamps, onList = scope === "list" && stamps.length > 0;
  const [filter, setFilter] = useState(NO_FILTER), [panel, setPanel] = useState(null), [listOpen, setListOpen] = useState(false);
  const { here, status: hereStatus, locate } = useHere();
  const [target, clearTarget] = useHashTarget("map");
  // "#map/<place id>" (from the List) opens that place.
  useEffect(() => {
    if (!target || !placeById.size) return;
    const place = placeById.get(target);
    if (place) { setSelected(place); setOpenId(null); setMode("peek"); setListOpen(false); if (!place.number) setScope("all"); }
    clearTarget();
  }, [target, placeById]);
  // Open on the middle of the list, close enough to tell its pins apart. Set
  // once per album, so swapping a stamp never moves the map.
  const cityCenter = city.center || { lat: 40.4406, lng: -79.9959 };
  const opening = useMemo(() => (album.status === "ready" ? albumView(stamps) : null), [album.id, album.status]);
  const center = opening?.center || cityCenter;
  const inCity = here && distance(here, center) <= (city.radiusKm || 10) + 15 ? here : null;
  const pile = usePileFlow(here);
  const events = useTonightEvents({ center: inCity || center, radiusKm: inCity ? 8 : city.radiusKm || 10, places });
  // Tonight draws from the city's own list, not from every mapped doorway.
  const venues = useMemo(() => { const own = stamps.filter(isVenue); return own.length >= 8 ? own : places; }, [stamps, places]);
  const tonight = useTonight({ cityId, places: venues, placeById, saves, outings, ready, here: inCity, events, center, radiusKm: city.radiusKm || 10 });
  const planOf = (pick) => planFor(pick, outings, { places, placeById });
  // What doing a pick would add to the album, for a pick with no other fact.
  const factOf = (pick) => { const stamp = pick.place && placeById.get(pick.place.id); return stamp?.number && states.get(stamp.id) !== "done" ? `Stamp ${stamp.number} on your list` : ""; };
  const tonightOpen = mode !== "peek" && !selected && places.length > 0;
  const openPick = mode === "open" ? tonight.picks.find((p) => p.id === openId) : null;

  // The filter decides what the map, the count and the list show.
  const shown = useMemo(() => (onList ? stamps : filterPlaces(places, states, filter)), [onList, stamps, places, states, filter]);
  const line = onList ? `${album.visits.size} of ${stamps.length} stamps` : countLine({ shown: shown.length, total: places.length, filter });
  const view = useMemo(() => (listOpen ? placesInView(shown, viewport?.bounds, viewport) : null), [listOpen, shown, viewport]);

  const padBottom = selected ? (selected.mapPhoto ? SHEET_PAD.photo : SHEET_PAD.plain) : tonightOpen ? panelHeight : SHEET_PAD.list;
  const focus = selected ? { lat: selected.lat, lng: selected.lng, key: `place-${selected.id}` }
    : openPick?.spot ? { lat: openPick.spot.lat, lng: openPick.spot.lng, key: `${openPick.id}@${Math.round(panelHeight / 40)}` }
    : follow && inCity ? { lat: inCity.lat, lng: inCity.lng, key: `here-${follow}` } : null;

  // One camera move to you per tap on the locate button, then the map is yours.
  useEffect(() => {
    if (!follow || !inCity) return;
    const timer = setTimeout(() => setFollow(0), 100);
    return () => clearTimeout(timer);
  }, [follow, inCity]);

  // Escape closes Tonight or the list (a sheet of its own closes first).
  useEffect(() => {
    const key = (event) => {
      if (event.key !== "Escape" || document.querySelector(".sheet-layer")) return;
      if (tonightOpen) setMode("peek"); else if (listOpen) setListOpen(false);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [tonightOpen, listOpen]);

  const pickPlace = (place) => { setSelected(place); if (place) { setOpenId(null); setMode("peek"); setListOpen(false); } };
  const chooseCity = (id) => { setSelected(null); setOpenId(null); setMode("peek"); setListOpen(false); setFilter(NO_FILTER); setScope("list"); setCityId(id); };
  const toggleTonight = () => { setSelected(null); setListOpen(false); setMode(tonightOpen ? "peek" : "dock"); };

  // Tonight's picks are a snapshot; planFromPick re-reads the save, so one
  // done or deleted elsewhere since is never overwritten.
  async function go(pick) {
    if (saving.current || !canEdit) return;
    saving.current = true; setPendingPick({ id: pick.id, action: 'plan' });
    try {
      const plan = planFromPick(pick, { outings: app.journal.libraryRef.current.outings, now: new Date(), places, placeById });
      if (!plan) { toast('No longer saved'); return; }
      await actions.put(plan);
    } catch (error) { toast(error.message); }
    finally { saving.current = false; setPendingPick(null); }
  }

  async function savePick(pick) {
    if (saving.current || !canEdit) return;
    saving.current = true; setPendingPick({ id: pick.id, action: 'save' });
    try {
      const record = saveFromPick(pick, { outings: app.journal.libraryRef.current.outings, places, placeById });
      if (record && await actions.put(record)) toast('Saved');
    } catch (error) { toast(error.message); }
    finally { saving.current = false; setPendingPick(null); }
  }

  const cityReady = cityStatus === "ready";
  const areaButton = !onList && city.nearby && viewport && viewport.zoom >= 12 && (areaStatus === 'loading' || !(city.areas || []).some((area) => distance(area.center, viewport) < 1));
  const filtered = !onList && isFiltered(filter);
  return (
    <div className={`map-page${listOpen ? " map-page-list" : ""}${selected || tonightOpen ? " map-page-sheet" : ""}`}>
      <WorldMap places={shown} states={states} loading={cityStatus === "loading" && !shown.length} cityId={cityId} center={center} zoom={opening?.zoom} here={inCity} onViewport={setViewport} warmTo={warmTo} focus={focus} padBottom={padBottom}
        selectedId={selected?.id || openPick?.place?.id || null}
        onSelect={pickPlace} />

      <div className="map-top">
        <div className="map-top-row">
          {!onList && <button type="button" className={`map-round map-filter${filtered ? " map-filter-on" : ""}`} aria-haspopup="dialog" onClick={() => setPanel("filter")}
            aria-label={filtered ? `Filter, ${line}` : "Filter"}>
            <Icon name="filter" size={20} />
          </button>}
          <div className="map-search">
            <button type="button" className="map-search-field" aria-haspopup="dialog"
              onClick={() => { setPanel("search"); setWarmTo(cities.filter((c) => c.id !== cityId && !c.nearby).map((c) => c.center)); }}
              aria-label={`Search places and cities, ${selected ? selected.name : city.name || "city"}`}>
              <Icon name="search" size={18} />
              <span className="map-search-text">{selected ? selected.name : city.name}</span>
            </button>
            {selected && <button type="button" className="map-search-clear" aria-label="Clear" onClick={() => setSelected(null)}><Icon name="close" size={14} /></button>}
          </div>
          <button type="button" className="map-round map-tonight" aria-label="Tonight" aria-expanded={tonightOpen} disabled={!places.length} onClick={toggleTonight}>
            <Icon name="moon" size={21} />
          </button>
        </div>
        {stamps.length > 0 && places.length > stamps.length && <SegmentedControl className="map-scope" label="Show" value={onList ? "list" : "all"} onChange={(value) => { setScope(value); setSelected(null); }}
          options={[{ value: "list", label: "Your list" }, { value: "all", label: "Everything" }]} />}
        <div className="map-notes">
          {!onList && <CityCoverage city={city} status={cityStatus} error={cityError} retry={retryCity} />}
          {city.nearby && areaMessage && <p role={areaStatus==='error'?'alert':'status'}>{areaMessage}</p>}
          {!onList && city.nearby && photoStatus==='loading' && <p role="status">Finding photos…</p>}
          {!onList && city.nearby && (photoStatus==='unavailable'||photoStatus==='partial') && <button className="map-photo-retry" type="button" onClick={retryPhotos}>Retry photos</button>}
          {cityReady && album.status !== "loading" && places.length === 0 && <p className="map-empty" role="status">No mapped outing places found here. Choose another city to explore.</p>}
        </div>
      </div>

      <div className="map-float">
        <div className="map-float-left">
          <button type="button" className={`map-glass map-locate${hereStatus === "on" ? " map-locate-on" : ""}`} onClick={() => { locate(); setFollow((n) => n + 1); }}
            aria-label={hereStatus === "denied" ? "Location blocked" : "Use my location"} aria-pressed={hereStatus === "on"} disabled={hereStatus === "denied"}>
            <Icon name="locate" size={20} />
          </button>
          {areaButton && <button type="button" className="map-glass map-area" disabled={areaStatus === 'loading' || !cityReady} onClick={() => searchArea({ lat: viewport.lat, lng: viewport.lng })}>
            <Icon name="download" size={18} /><span>{areaStatus === 'loading' ? 'Downloading…' : 'Search this area'}</span>
          </button>}
        </div>
        <button type="button" className="map-add" disabled={!canEdit} onClick={() => pile.open({ type: "add" })}>
          <Icon name="add" size={18} /><span>Save a place</span>
        </button>
      </div>

      {!selected && !tonightOpen && <MapList line={line} open={listOpen} setOpen={setListOpen} view={view} states={states} onPick={pickPlace} />}

      {tonightOpen && (
        <TonightPanel key={cityId} tonight={tonight} mode={mode} setMode={setMode} openId={openId} setOpenId={setOpenId}
          planOf={planOf} factOf={factOf} canEdit={canEdit} states={states} pendingPick={pendingPick} onSave={savePick} onHeight={setPanelHeight}
          onGo={go} onDone={(plan) => actions.visit(plan)} />
      )}

      {selected && (
        <PlaceSheet place={selected} here={inCity} onClose={() => setSelected(null)} />
      )}
      {panel === "search" && <CitySearch cities={cities} cityId={cityId} onChange={chooseCity} onClose={() => setPanel(null)}
        places={places} states={states} onPlace={pickPlace} />}
      {panel === "filter" && <MapFilterSheet places={places} states={states} filter={filter} onChange={setFilter} onClose={() => setPanel(null)} />}
      {pile.element}
    </div>
  );
}

function PlaceSheet({ place, here, onClose }) {
  const { states, saves, outings, places, placeById, actions, canEdit, toast } = useApp();
  const state = states.get(place.id) || null;
  const save = state === "saved" ? saveForPlace(place, saves, places, placeById) : null;
  const plan = state === "planned" ? planFor({ place }, outings, { places, placeById }) : null;
  const km = here ? distance(here, place) : null;
  const facts = [placeLine(place), km != null && distanceText(km)].filter(Boolean).join(" · ");
  const source = save ? fromLine(save) : "";
  const articleUrl = validArticleUrl(place.remotePhoto?.articleUrl);
  const planned = plan ? (plan.planDate === tonightDate() ? "On tonight's plan" : plan.planDate ? `Planned ${shortDay(plan.planDate)}` : "Planned") : "Planned";
  async function addToPile() {
    let record;
    try { record = makeSave({ place }); } catch (e) { toast(e.message); return; }
    await actions.put(record);
  }
  return (
    <Sheet key={place.id} title={place.name} modal={false} onClose={onClose} className="place-sheet"
      media={place.mapPhoto ? <PlacePhoto photo={place.mapPhoto} /> : null}
      headerExtra={<Icon name={kindIcon(place.category)} className={`map-kind map-kind-${state || "none"}`} />}>
      {facts && <p className="map-place-line t-tab">{[place.number && `Stamp ${place.number}`, facts].filter(Boolean).join(" · ")}</p>}
      {place.line && <p className="map-place-why">{place.line}</p>}
      {articleUrl && <Button variant="text" icon="link" className="map-place-article" href={articleUrl}>Read on Wikipedia</Button>}
      {place.id.startsWith('ofm-') && <p className="map-place-source">Map listing; check current details before going. <a href={place.sourceUrl} target="_blank" rel="noreferrer">View source</a></p>}
      {state === "done" && <p className="map-place-state map-place-done"><Icon name="check" size={16} />Done</p>}
      {state === "planned" && <p className="map-place-state map-place-saved">{planned}</p>}
      {source && <p className="map-place-state map-place-saved">{source}</p>}
      <div className="map-place-actions">
        <Button variant="quiet" icon={state === "saved" ? "check" : "pile"} className={state === "saved" ? "map-saved" : ""}
          disabled={!canEdit || !!state} onClick={addToPile}>{state === "saved" ? "Saved" : "Save"}</Button>
        <Button variant="primary" icon="check" disabled={!canEdit}
          onClick={() => (plan ? actions.visit(plan) : save ? actions.visit(save) : actions.saveVisit(place))}>I went</Button>
        <Button variant="quiet" icon="directions" href={directions(place)} aria-label="Directions" />
      </div>
    </Sheet>
  );
}

// The place's photo with one line of credit: author and licence for an openly
// licensed photo, the site it came from for a venue website photo. Places
// without one show nothing here, never a placeholder.
function PlacePhoto({ photo }) {
  const credit = photoCredit(photo);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <figure className="map-photo">
      <img src={photo.card} crossOrigin={photo.remoteKey ? "anonymous" : undefined} alt="" decoding="async" onError={() => setFailed(true)} />
      {credit && (
        <figcaption>
          Photo{photo.remoteKey ? " (cropped) " : " "}
          {credit.href ? <a href={credit.href} target="_blank" rel="noreferrer">{credit.text}</a> : credit.text}
          {credit.licence && <> · {credit.licenceHref ? <a href={credit.licenceHref} target="_blank" rel="noreferrer">{credit.licence}</a> : credit.licence}</>}
        </figcaption>
      )}
    </figure>
  );
}
