// MapPage — owner: builder A (with src/map/ and src/tonight/).
//
// Contract: takes no props; reads everything from useApp() (src/app/AppContext.js).
// Owner's rules here: the map opens with nothing selected; no numbered
// clusters; no carousels; sheets dismiss by swiping down; no +/- buttons or
// permanent info icon. Tonight's Three (src/decide.js) is docked at the bottom.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { directions } from "../app/routes";
import { validArticleUrl } from "../city/worldImagery";
import useHashTarget from "../app/useHashTarget";
import CitySwitcher from "../city/CitySwitcher";
import CityCoverage from "../city/CityCoverage";
import { photoCredit } from "../city/placePhotos";
import { count, distanceText, placeLine } from "../city/placeText";
import WorldMap from "../map/WorldMap";
import { distance } from "../recommendations.js";
import { makeSave } from "../saves";
import TonightPanel from "../tonight/TonightPanel";
import { doneEffect, doneIdsFrom, pickFact, shortDay } from "../done/boardView";
import { fromLine, tonightDate } from "../pile/pile";
import { planFor, planFromPick, saveForPlace, saveFromPick } from "../tonight/tonightModel";
import useHere from "../tonight/useHere";
import useTonight from "../tonight/useTonight";
import useTonightEvents from "../tonight/useTonightEvents";
import { Button, Icon, Sheet, kindIcon } from "../ui";
import "./MapPage.css";

export default function MapPage() {
  const app = useApp();
  const { places, placeById, states, city, cityId, cities, setCityId, cityStatus, cityError, retryCity, progress, board, saves, outings, ready, actions, canEdit, toast } = app;
  const [selected, setSelected] = useState(null);
  const [pendingPick, setPendingPick] = useState(null), saving = useRef(false);
  const [viewport,setViewport]=useState(null);
  const headerRef=useRef(null), [headerHeight,setHeaderHeight]=useState(0);
  useEffect(()=>{
    const header=headerRef.current;
    const measure=()=>setHeaderHeight(header.getBoundingClientRect().height);
    const observer=new ResizeObserver(measure);observer.observe(header);measure();
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>setSelected(current=>current?(placeById.get(current.id)||current):null),[placeById]);
  const {searchArea,areaStatus,areaMessage,photoStatus,retryPhotos}=app;
  const [follow, setFollow] = useState(0), [warmTo, setWarmTo] = useState(null);
  const [mode, setMode] = useState("peek"), [openId, setOpenId] = useState(null), [panelHeight, setPanelHeight] = useState(0);
  const { here, status: hereStatus, locate } = useHere();
  const [target, clearTarget] = useHashTarget("map");
  // "#map/<place id>" (from the Board) opens that place.
  useEffect(() => {
    if (!target || !placeById.size) return;
    const place = placeById.get(target);
    if (place) { setSelected(place); setOpenId(null); }
    clearTarget();
  }, [target, placeById]);
  const center = city.center || { lat: 40.4406, lng: -79.9959 };
  const inCity = here && distance(here, center) <= (city.radiusKm || 10) + 15 ? here : null;
  const events = useTonightEvents({ center: inCity || center, radiusKm: inCity ? 8 : city.radiusKm || 10, places });
  const tonight = useTonight({ cityId, places, placeById, saves, outings, ready, here: inCity, events, center, radiusKm: city.radiusKm || 10 });
  const doneIds = useMemo(() => doneIdsFrom(states), [states]);
  const planOf = (pick) => planFor(pick, outings, { places, placeById });
  // What doing a pick would add to the board, for a pick with no other fact.
  const factOf = (pick) => (pick.place ? pickFact(doneEffect({ board, doneIds, place: pick.place, visitDate: tonightDate() })) : "");
  const openPick = mode === "open" ? tonight.picks.find((p) => p.id === openId) : null;
  // A place sheet covers roughly the lower 300 px of the map, 470 with a photo.
  const focus = selected ? { lat: selected.lat, lng: selected.lng, key: `place-${selected.id}` }
    : openPick?.spot ? { lat: openPick.spot.lat, lng: openPick.spot.lng, key: `${openPick.id}@${Math.round(panelHeight / 40)}` }
    : follow && inCity ? { lat: inCity.lat, lng: inCity.lng, key: `here-${follow}` } : null;

  // One camera move to you per tap on the locate button, then the map is yours.
  useEffect(() => {
    if (!follow || !inCity) return;
    const timer = setTimeout(() => setFollow(0), 100);
    return () => clearTimeout(timer);
  }, [follow, inCity]);

  // Tonight's picks are a snapshot; planFromPick re-reads the save, so one
  // done or deleted elsewhere since is never overwritten.
  async function go(pick) {
    if (saving.current || !canEdit) return;
    saving.current = true; setPendingPick({ id: pick.id, action: 'plan' });
    try {
      const plan = planFromPick(pick, { outings: app.journal.libraryRef.current.outings, now: new Date(), places, placeById });
      if (!plan) { toast('No longer on your pile'); return; }
      await actions.put(plan);
    } catch (error) { toast(error.message); }
    finally { saving.current = false; setPendingPick(null); }
  }

  async function savePick(pick) {
    if (saving.current || !canEdit) return;
    saving.current = true; setPendingPick({ id: pick.id, action: 'save' });
    try {
      const record = saveFromPick(pick, { outings: app.journal.libraryRef.current.outings, places, placeById });
      if (record && await actions.put(record)) toast('Saved to Pile');
    } catch (error) { toast(error.message); }
    finally { saving.current = false; setPendingPick(null); }
  }

  return (
    <div className="map-page" style={{'--map-head-height':`${headerHeight}px`}}>
      <WorldMap places={places} states={states} loading={cityStatus === "loading"} cityId={cityId} center={center} here={inCity} onViewport={setViewport} warmTo={warmTo} focus={focus} padBottom={selected ? (selected.mapPhoto ? 470 : 300) : panelHeight}
        selectedId={selected?.id || openPick?.place?.id || null}
        onSelect={(place) => { setSelected(place); if (place) setOpenId(null); }} />
      <header className="map-head" ref={headerRef}>
        <div className="map-head-row">
          <CitySwitcher cities={cities} cityId={cityId} onOpen={() => setWarmTo(cities.filter((c) => c.id !== cityId && !c.nearby).map((c) => c.center))} onChange={(id) => { setSelected(null); setOpenId(null); setMode("peek"); setCityId(id); }} />
          {progress && cityStatus === "ready" && (
            <p className="map-count t-tab" aria-label={`${count(progress.done)} of ${count(progress.total)} done`}>
              <span className="map-count-done">{count(progress.done)}</span> of {count(progress.total)}
            </p>
          )}
          <button type="button" className={`map-locate${hereStatus === "on" ? " map-locate-on" : ""}`} onClick={() => { locate(); setFollow((n) => n + 1); }}
            aria-label={hereStatus === "denied" ? "Location blocked" : "Use my location"} aria-pressed={hereStatus === "on"} disabled={hereStatus === "denied"}>
            <Icon name="locate" size={20} />
          </button>
        </div>
        <CityCoverage city={city} status={cityStatus} error={cityError} retry={retryCity} />
      </header>

      {city.nearby && !selected && <div className="map-area-tools">
        {viewport && viewport.zoom>=12 && (areaStatus==='loading' || !(city.areas||[]).some(area=>distance(area.center,viewport)<1)) && <button className="btn btn-primary" type="button" disabled={areaStatus==='loading'||cityStatus!=='ready'} onClick={()=>searchArea({lat:viewport.lat,lng:viewport.lng})}>{areaStatus==='loading'?'Downloading area…':'Search this area'}</button>}
        {areaMessage && <p role={areaStatus==='error'?'alert':'status'}>{areaMessage}</p>}
        {photoStatus==='loading' && <p role="status">Finding photos…</p>}
        {(photoStatus==='unavailable'||photoStatus==='partial') && <button className="map-photo-retry" type="button" onClick={retryPhotos}>Retry photos</button>}
      </div>}
      {cityStatus === "ready" && places.length === 0 && <p className="map-empty" role="status">No mapped outing places found here. Choose another city to explore.</p>}

      {!selected && places.length > 0 && (
        <TonightPanel key={cityId} tonight={tonight} mode={mode} setMode={setMode} openId={openId} setOpenId={setOpenId}
          planOf={planOf} factOf={factOf} canEdit={canEdit} states={states} pendingPick={pendingPick} onSave={savePick} onHeight={setPanelHeight}
          onGo={go} onDone={(plan) => actions.visit(plan)} />
      )}

      {selected && (
        <PlaceSheet place={selected} here={inCity} onClose={() => setSelected(null)} />
      )}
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
      {facts && <p className="map-place-line t-tab">{facts}</p>}
      {articleUrl && <Button variant="text" icon="link" className="map-place-article" href={articleUrl}>Read on Wikipedia</Button>}
      {place.id.startsWith('ofm-') && <p className="map-place-source">Map listing; check current details before going. <a href={place.sourceUrl} target="_blank" rel="noreferrer">View source</a></p>}
      {state === "done" && <p className="map-place-state map-place-done"><Icon name="check" size={16} />Done</p>}
      {state === "planned" && <p className="map-place-state map-place-saved">{planned}</p>}
      {source && <p className="map-place-state map-place-saved">{source}</p>}
      <div className="map-place-actions">
        <Button variant="quiet" icon={state === "saved" ? "check" : "pile"} className={state === "saved" ? "map-saved" : ""}
          disabled={!canEdit || !!state} onClick={addToPile}>{state === "saved" ? "Saved" : "Save"}</Button>
        <Button variant="primary" icon="check" disabled={!canEdit}
          onClick={() => (plan ? actions.visit(plan) : save ? actions.visit(save) : actions.saveVisit(place))}>Done</Button>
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
