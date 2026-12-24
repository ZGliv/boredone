// One place, in the panel every page uses: its photo, its name and one line,
// what you can do about it; then more about it, what is near, and where the
// words come from. On a phone's map it stands low (peek) until pulled up.
import React, { useMemo, useState } from "react";
import { nearbyPlaces } from "../album/explore.js";
import { useApp } from "../app/AppContext";
import Panel from "../app/Panel";
import { directions, targetHash } from "../app/routes";
import { kindLabel, placeLine, streetOf } from "../city/placeText";
import { validArticleUrl } from "../city/worldImagery";
import { factDate, verdictLabel } from "../done/boardView";
import { awayText, usesMiles } from "../map/homeText.js";
import { tonightDate } from "../pile/pile";
import { SaveNotes } from "../pile/SaveSheet";
import usePileFlow from "../pile/usePileFlow";
import { distance } from "../recommendations.js";
import useHere from "../tonight/useHere";
import { Button, Icon } from "../ui";
import { planDay } from "../went/days.js";
import Bar from "./PlaceBar";
import PlacePhoto from "./PlacePhoto";
import PlaceThumb from "./PlaceThumb";
import { townOf, useLooks } from "./looks.js";
import useAbout from "./about";
import usePlace from "./usePlace";
import useScreen from "./useScreen";
import "./place.css";

const NONE = [];
const CC = "https://creativecommons.org/licenses/by-sa/4.0/";

//   back: the page underneath, by name; none when it is the map
//   onBack: to what was there before; onClose: away with it, to the map
//   onPlace: another place takes its turn
export default function PlacePage({ place, ...rest }) { return place ? <Place place={place} {...rest} /> : <Missing {...rest} />; }

function Missing({ back, wanted, loading, onBack, onClose }) {
  const { album } = useApp(), failed = album.standIn || album.status === "error" || (wanted.startsWith("wd:") && album.beyondFailed), screen = useScreen(onBack, { modal: false }), city = album.name || "this city";
  return (
    <Panel ref={screen} className="place" label="Place" onClose={onBack}>
      <Bar back={back} onBack={onBack} onClose={onClose} />
      {loading ? <p className="place-none" role="status">Opening the place</p> : <div className="place-none">
        <h1>{failed ? "This did not load" : "Not on this list"}</h1>
        <p>{failed ? `The list for ${city} is not here yet, and this place is on it.` : `This place is not in the list for ${city}. Go back and pick another one.`}</p>
        {failed && <Button kind="plain" onClick={album.retry}>Try again</Button>}
      </div>}
    </Panel>
  );
}

function Place({ place: record, back, peek, onBack, onClose, onExpand, onPeekHeight, onPlace }) {
  const { album, city, places, states, placeById, cities, setCityId, actions, canEdit, toast, navigate } = useApp(), screen = useScreen(peek ? onClose : onBack, { modal: false });
  // One you saved or went to in another city: as it looks there, and the way to it.
  const outside = useMemo(() => (placeById.has(record.id) ? NONE : [{ place: record }]), [record, placeById]), lookOf = useLooks(outside);
  const place = useMemo(() => (outside.length ? lookOf(outside[0]) : record), [record, outside, lookOf]);
  const town = outside.length > 0 && album.index ? townOf(outside[0], { index: album.index, cities }) : null, elsewhere = town && town.key !== album.id ? town : null;
  // The map waits for the city's places before it looks for this one.
  const showThere = () => { setCityId(elsewhere.city); navigate(targetHash("map", place.at || place.id)); };
  const { here } = useHere(), pile = usePileFlow(here), mine = usePlace(place), { visit, been, plan, save, state } = mine;
  const about = useAbout(place), miles = usesMiles(city, album.index);
  const next = useMemo(() => nearbyPlaces(place, places, { listed: new Set(album.stamps.map((s) => s.id)) }), [place, places, album.stamps]);
  const away = here ? distance(here, place) : null, near = placeLine(place), kind = kindLabel(place.category);
  const facts = [kind, near !== kind && near.replace(kind, "").trim(), elsewhere?.name, away != null && away < 100 && `${awayText(away, miles)} away`].filter(Boolean).join(" · ");
  const articleUrl = about?.url || validArticleUrl(place.remotePhoto?.articleUrl), view = mine.photo || place.mapPhoto?.card || "", [lost, setLost] = useState(""), pictured = !!view && lost !== view;
  const written = place.source === "Wikipedia" || place.source === "Wikivoyage" ? place.source : "", street = streetOf(place.address);
  const planned = plan && (plan.planDate === tonightDate() ? "On tonight's plan" : `Planned: ${planDay(plan.planDate, tonightDate())}`);
  function swap() {
    const done = album.swap(place);
    if (!done) { toast("No other place left to swap in"); return; }
    (back ? onBack : onClose)();
    toast(`${done.name} is on your list instead`, { action: { label: "Undo", run: done.undo } });
  }

  return (
    <Panel ref={screen} className={`place${pictured ? "" : " is-plain"}`} label={place.name} peek={peek} onClose={peek ? onClose : onBack} onExpand={onExpand} onPeekHeight={onPeekHeight}>
      <Bar back={back} onBack={onBack} onClose={onClose} />
      <div className="panel-peek">
        <PlacePhoto className="place-photo" own={mine.photo} photo={place.mapPhoto} name={place.name} width={420} onNone={() => setLost(view)} />
        <div className="place-text">
          <div className="place-name">
            {!pictured && <PlaceThumb place={place} />}
            <div>
              <h1>{peek ? <button type="button" aria-expanded="false" onClick={onExpand}>{place.name}</button> : place.name}</h1>
              {facts && <p className="place-facts">{facts}</p>}
            </div>
          </div>
          {(visit || plan) && <p className={`state${visit ? "" : " is-saved"}`}>{visit ? been : planned}</p>}
          {place.line && <p className="place-line">{place.line}</p>}
          <div className="actions">
            {visit ? <Button kind="plain" disabled={!canEdit} onClick={mine.went}>Change your visit</Button> : <Button disabled={!canEdit} onClick={mine.went}>I went</Button>}
            {!visit && !plan && <Button kind="plain" className={state ? "is-saved" : ""} aria-pressed={!!state} disabled={!canEdit || (!!state && !save)} onClick={mine.toggle}><Icon name="bookmark" size={18} fill={!!state} />{state ? "Saved" : "Save"}</Button>}
            {plan && <Button kind="plain" disabled={!canEdit} onClick={() => actions.edit(plan)}>Change plan</Button>}
            <Button kind="plain" href={directions(place)}>Directions</Button>
          </div>
        </div>
      </div>
      <div className="place-rest" inert={peek ? "" : undefined}>
        {save && <section className="place-saved" aria-label="Saved">
          <SaveNotes save={save} now={new Date()} canEdit={canEdit} onDates={(change) => pile.dates(save, change)} />
          <div className="actions">
            <Button kind="plain" disabled={!canEdit} onClick={() => pile.tonight(save)}>{pile.goLabel(save)}</Button>
            <Button kind="text" disabled={!canEdit} onClick={() => pile.open({ type: "save", id: save.id, finding: true })}>Wrong place</Button>
          </div>
        </section>}
        {about && <section aria-label="About">
          <h2 className="group-title">About</h2>
          <p className="place-about">{about.text}</p>
          <p className="note"><a href={about.url} target="_blank" rel="noreferrer">Read on Wikipedia</a>, under <a href={CC} target="_blank" rel="noreferrer">CC BY-SA 4.0</a></p>
        </section>}
        {next.length > 0 && <section aria-label="Nearby">
          <h2 className="group-title">Nearby</h2>
          <ul className="near">{next.map((row) => <li key={row.place.id}>
            <button type="button" onClick={() => onPlace(row.place)}>
              <PlaceThumb place={row.place} state={states.get(row.place.id)} size={136} />
              <b>{row.place.name}</b><small>{[kindLabel(row.place.category), awayText(row.away / 1000, miles)].join(" · ")}</small>
            </button>
          </li>)}</ul>
        </section>}
        <div className="place-more">
          {visit && <button type="button" onClick={() => navigate(targetHash("journal", visit.id))}><span>In your journal</span><small>{[factDate(visit.visitDate), verdictLabel(visit.rating)].filter(Boolean).join(" · ")}</small><Icon name="forward" size={18} /></button>}
          {visit && !mine.photo && <button type="button" disabled={!canEdit} onClick={() => actions.edit(visit)}><span>Add your photo</span><Icon name="camera" size={18} /></button>}
          {visit && <button type="button" disabled={!canEdit} onClick={() => actions.saveVisit(place)}><span>I went again</span><Icon name="plus" size={18} /></button>}
          {back && placeById.has(place.id) ? <button type="button" onClick={() => navigate(targetHash("map", place.id))}><span>Show on map</span>{street && <small>{street}</small>}<Icon name="map" size={18} /></button>
            : elsewhere?.city ? <button type="button" onClick={showThere}><span>Show on map</span><small>{elsewhere.name}</small><Icon name="map" size={18} /></button>
            : street && <div><span>Address</span><small>{street}</small></div>}
          {place.website && <a href={place.website} target="_blank" rel="noreferrer"><span>Website</span><Icon name="out" size={18} /></a>}
          {!visit && album.status === "ready" && album.stamps.some((s) => s.id === place.id) && <button type="button" onClick={swap}><span>Swap it for another place</span><Icon name="shuffle" size={18} /></button>}
        </div>
        {written && place.sourceUrl && !(about && written === "Wikipedia") && <p className="note"><a href={place.sourceUrl} target="_blank" rel="noreferrer">Read on {written}</a>. {place.line ? "The line at the top is shortened from it" : "Most of this list is picked from it"}, by its volunteer writers, under <a href={CC} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.</p>}
        {articleUrl && !about && written !== "Wikipedia" && <p className="note"><a href={articleUrl} target="_blank" rel="noreferrer">Read on Wikipedia</a></p>}
        {place.source === "Wikidata" && <p className="note">Found through <a href={place.sourceUrl} target="_blank" rel="noreferrer">Wikidata</a>. Check it is open before going.</p>}
        {place.id.startsWith("ofm-") && <p className="note">Map listing; check current details before going.{place.sourceUrl && <> <a href={place.sourceUrl} target="_blank" rel="noreferrer">View source</a></>}</p>}
      </div>
      {pile.element}
    </Panel>
  );
}
