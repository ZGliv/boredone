// One place, in the panel every page uses: its photo, its name and one line,
// what you can do about it, and where the words come from.
import React from "react";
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
import { Button, Icon, IconButton } from "../ui";
import { planDay } from "../went/days.js";
import PlacePhoto from "./PlacePhoto";
import usePlace from "./usePlace";
import useScreen from "./useScreen";
import "./place.css";

const CC = "https://creativecommons.org/licenses/by-sa/4.0/";

//   back: the page underneath, by name; none when it is the map
export default function PlacePage({ place, ...rest }) { return place ? <Place place={place} {...rest} /> : <Missing {...rest} />; }

function Head({ back, onClose, children }) {
  const { navigate } = useApp();
  return (
    <header className="page-head">
      {back ? <Button kind="text" className="page-back" onClick={onClose}><Icon name="back" size={18} />{back}</Button> : <span />}
      {children}
      <IconButton icon="close" label="Close, back to the map" className="page-close" onClick={back ? () => navigate("map") : onClose} />
    </header>
  );
}

function Missing({ back, loading, onClose }) {
  const { album } = useApp(), failed = album.standIn || album.status === "error", screen = useScreen(onClose, { modal: false }), city = album.name || "this city";
  return (
    <Panel ref={screen} className="place" label="Place" onClose={onClose}>
      <Head back={back} onClose={onClose} />
      {loading ? <p role="status">Opening the place</p> : <div className="place-none">
        <h1>{failed ? "This did not load" : "Not on this list"}</h1>
        <p>{failed ? `The list for ${city} is not here yet, and this place is on it.` : `This place is not in the list for ${city}. Go back and pick another one.`}</p>
        {failed && <Button kind="plain" onClick={album.retry}>Try again</Button>}
      </div>}
    </Panel>
  );
}

function Place({ place, back, onClose }) {
  const { album, city, placeById, actions, canEdit, toast, navigate } = useApp(), screen = useScreen(onClose, { modal: false });
  const { here } = useHere(), pile = usePileFlow(here), mine = usePlace(place), { visit, been, plan, save, state } = mine;
  const away = here ? distance(here, place) : null, near = placeLine(place), kind = kindLabel(place.category);
  const facts = [kind, near !== kind && near.replace(kind, "").trim(), away != null && away < 100 && `${awayText(away, usesMiles(city, album.index))} away`].filter(Boolean).join(" · ");
  const articleUrl = validArticleUrl(place.remotePhoto?.articleUrl);
  const written = place.source === "Wikipedia" || place.source === "Wikivoyage" ? place.source : "", street = streetOf(place.address);
  function swap() {
    const done = album.swap(place);
    if (!done) { toast("No other place left to swap in"); return; }
    onClose();
    toast(`${done.name} is on your list instead`, { action: { label: "Undo", run: done.undo } });
  }

  return (
    <Panel ref={screen} className="place" label={place.name} onClose={onClose} foot={
      <div className="actions">
        <Button disabled={!canEdit} onClick={mine.went}>{visit ? "Change your visit" : "I went"}</Button>
        <Button kind="plain" href={directions(place)}>Directions</Button>
      </div>}>
      <Head back={back} onClose={onClose} />
      <PlacePhoto className="place-photo" own={mine.photo} photo={place.mapPhoto} name={place.name} width={420} />
      <div className="place-text">
        {facts && <span className="eyebrow">{facts}</span>}
        <h1>{place.name}</h1>
        {place.line && <p className="place-line">{place.line}</p>}
        <div className="place-states">
          {visit ? <Button kind="plain" onClick={() => navigate(targetHash("journal", visit.id))}><Icon name="check" size={18} />{been}</Button>
            : plan ? <Button kind="plain" className="is-saved" disabled={!canEdit} onClick={() => actions.edit(plan)}>Planned: {planDay(plan.planDate, tonightDate())}</Button>
            : <Button kind="plain" className={state ? "is-saved" : ""} aria-pressed={!!state} disabled={!canEdit || (!!state && !save)} onClick={mine.toggle}><Icon name="bookmark" size={18} fill={!!state} />{state ? "Saved" : "Save"}</Button>}
          {visit && <span className="note">{[factDate(visit.visitDate), verdictLabel(visit.rating)].filter(Boolean).join(" · ")}</span>}
        </div>
      </div>
      {save && <section className="place-saved" aria-label="Saved">
        <SaveNotes save={save} now={new Date()} canEdit={canEdit} onDates={(change) => pile.dates(save, change)} />
        <div className="actions">
          <Button kind="plain" disabled={!canEdit} onClick={() => pile.tonight(save)}>{pile.goLabel(save)}</Button>
          <Button kind="text" disabled={!canEdit} onClick={() => pile.open({ type: "save", id: save.id, finding: true })}>Wrong place</Button>
        </div>
      </section>}
      <div className="place-more">
        {placeById.has(place.id) && <button type="button" onClick={() => navigate(targetHash("map", place.id))}><span>Show on map</span>{street && <small>{street}</small>}<Icon name="map" size={18} /></button>}
        {place.website && <a href={place.website} target="_blank" rel="noreferrer"><span>Website</span><Icon name="out" size={18} /></a>}
        {visit ? <button type="button" disabled={!canEdit} onClick={() => actions.saveVisit(place)}><span>I went again</span><Icon name="plus" size={18} /></button>
          : album.status === "ready" && album.stamps.some((s) => s.id === place.id) && <button type="button" onClick={swap}><span>Swap it for another place</span><Icon name="shuffle" size={18} /></button>}
      </div>
      {written && place.sourceUrl && <p className="note"><a href={place.sourceUrl} target="_blank" rel="noreferrer">Read on {written}</a>. {place.line ? "The line above is shortened from it" : "This list is picked from it"}, by its volunteer writers, under <a href={CC} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.</p>}
      {articleUrl && written !== "Wikipedia" && <p className="note"><a href={articleUrl} target="_blank" rel="noreferrer">Read on Wikipedia</a></p>}
      {place.id.startsWith("ofm-") && <p className="note">Map listing; check current details before going.{place.sourceUrl && <> <a href={place.sourceUrl} target="_blank" rel="noreferrer">View source</a></>}</p>}
      {pile.element}
    </Panel>
  );
}
