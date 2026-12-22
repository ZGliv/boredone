// One place, full screen over the page it was opened from: its name, its photo,
// why it is on the list, and the ground it stands on. Its own building is the
// button: press it when you have been.
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { directions, targetHash } from "../app/routes";
import { atStamps } from "../album/album.js";
import { ordinal, rankedVisits, rankGroup } from "../album/ranks.js";
import { matchVisits } from "../cityBoard.js";
import { photoCredit } from "../city/placePhotos";
import { placeLine, streetOf } from "../city/placeText";
import { validArticleUrl } from "../city/worldImagery";
import { factDate, verdictLabel } from "../done/boardView";
import { awayText, usesMiles } from "../map/homeText.js";
import { tonightDate } from "../pile/pile";
import { SaveNotes } from "../pile/SaveSheet";
import usePileFlow from "../pile/usePileFlow";
import { distance } from "../recommendations.js";
import { makeSave } from "../saves";
import Ground from "../shapes/Ground";
import { planFor, saveForPlace } from "../tonight/tonightModel";
import useHere from "../tonight/useHere";
import { Word } from "../ui";
import { planDay } from "../went/days.js";
import { fitName, pieces } from "./fitName.js";
import useScreen from "./useScreen";
import "./place.css";

const CC = "https://creativecommons.org/licenses/by-sa/4.0/";

//   back: the page underneath, by name
export default function PlacePage({ place, back, loading, onClose }) {
  const { album } = useApp(), failed = album.standIn || album.status === "error", screen = useScreen(onClose);
  return (
    <section ref={screen} className="place" role="dialog" aria-modal="true" aria-label={place?.name || "Place"} tabIndex={-1}>
      <Word side="right" over className="place-back" onClick={onClose}>{back}</Word>
      {place ? <Place place={place} onClose={onClose} /> : loading ? <p className="place-none" role="status">Opening the place</p> : (
        <div className="place-none">
          <h1 className="set">{failed ? "This did not load" : "Not on this list"}</h1>
          <p>{failed ? `The list for ${album.name || "this city"} is not here yet, and this place is on it.` : `This place is not in the list for ${album.name || "this city"}. Go back and press another one.`}</p>
          {failed && <Word side="left" onClick={album.retry}>Try again</Word>}
        </div>
      )}
    </section>
  );
}

function Place({ place, onClose }) {
  const { album, city, states, saves, outings, ranks, places, placeById, actions, canEdit, toast, navigate } = useApp();
  const { here } = useHere(), saving = useRef(false), pile = usePileFlow(here);
  const { visit, rank, photo: own } = useMemo(() => visitsTo(place, album.stamps, outings, ranks), [place, album.stamps, outings, ranks]);
  // The save or plan behind this place, at any branch of it. One kept in
  // another city is not among the open city's states.
  const original = (hit) => (hit && outings.find((o) => o.id === hit.id)) || null;
  const plan = visit ? null : original(planFor({ place }, atStamps(album.stamps, outings), { places, placeById }));
  const save = visit || plan ? null : original(saveForPlace(place, atStamps(album.stamps, saves), places, placeById)) || saves.find((s) => s.place?.id === place.id) || null;
  const state = visit ? "done" : plan ? "planned" : save ? "saved" : states.get(place.id) || "";

  const away = here ? distance(here, place) : null;
  const facts = [placeLine(place), away != null && away < 100 && `${awayText(away, usesMiles(city, album.index))} away`].filter(Boolean).join(", ");
  const articleUrl = validArticleUrl(place.remotePhoto?.articleUrl);
  const written = place.source === "Wikipedia" || place.source === "Wikivoyage" ? place.source : "";

  async function saveIt() {
    if (saving.current) return;
    saving.current = true;
    try { await actions.put(makeSave({ place })); } catch (error) { toast(error.message); }
    saving.current = false;
  }
  function swap() {
    const done = album.swap(place);
    if (!done) { toast("No other place left to swap in"); return; }
    onClose();
    toast(`${done.name} is on your list instead`, { action: { label: "Undo", run: done.undo } });
  }
  const went = () => { if (visit) actions.edit(visit); else if (plan || save) actions.visit(plan || save); else actions.saveVisit(place); };
  const label = visit ? (rank ? ordinal(rank) : "Been") : "I went";

  return (
    <>
      <div className="place-top">
        <header className="place-head"><Name>{place.name}</Name></header>
        <Photo key={own ? "own" : place.mapPhoto?.card} own={own} photo={place.mapPhoto} name={place.name}>
          {(credit) => (place.line || facts || credit) && (
            <div className="place-words">
              {place.line && <p className="place-line">{place.line}</p>}
              {facts && <p className={place.line ? "place-facts" : "place-line"}>{facts}</p>}
              {credit}
            </div>
          )}
        </Photo>
        <Ground className="place-ground" place={place} state={state} label={label} disabled={!canEdit} fill={0.75} foot={96} corner
          say={visit ? `${label}${rank ? " in your order" : ""}. Change your visit` : undefined} onPress={went}>
          <div className="place-do">
            {visit ? <Word side="left" over sub={[factDate(visit.visitDate), verdictLabel(visit.rating).toLowerCase()].filter(Boolean).join(", ")} onClick={() => navigate(targetHash("journal", visit.id))}>Your visit</Word>
              : plan ? <Word side="left" over className="word-saved" sub={planDay(plan.planDate, tonightDate())} disabled={!canEdit} onClick={() => actions.edit(plan)}>Planned</Word>
              : save ? <Word side="left" over className="word-saved" aria-pressed="true" disabled={!canEdit} onClick={() => actions.remove(save)}>Saved</Word>
              : <Word side="left" over disabled={!canEdit || !!state} onClick={saveIt}>{state === "planned" ? "Planned" : state ? "Saved" : "Save"}</Word>}
            <Word side="right" over href={directions(place)} sub={streetOf(place.address)}>Directions</Word>
          </div>
        </Ground>
      </div>
      <footer className="place-more">
        {save && <section className="place-saved" aria-label="Saved">
          <SaveNotes save={save} now={new Date()} canEdit={canEdit} onDates={(change) => pile.dates(save, change)} />
          <div className="words">
            <Word disabled={!canEdit} onClick={() => pile.tonight(save)}>{pile.goLabel(save)}</Word>
            <Word disabled={!canEdit} onClick={() => pile.open({ type: "save", id: save.id, finding: true })}>Wrong place</Word>
          </div>
        </section>}
        <div className="words">
          {placeById.has(place.id) && <Word onClick={() => navigate(targetHash("map", place.id))}>Show on map</Word>}
          {place.website && <Word href={place.website}>Website</Word>}
          {visit ? <Word disabled={!canEdit} onClick={() => actions.saveVisit(place)}>I went again</Word>
            : album.status === "ready" && place.number && <Word onClick={swap}>Swap it out</Word>}
        </div>
        {written && place.sourceUrl && <p><a href={place.sourceUrl} target="_blank" rel="noreferrer">Read on {written}</a>. {place.line ? "The line above is shortened from it" : "This list is picked from it"}, by its volunteer writers, under <a href={CC} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.</p>}
        {articleUrl && written !== "Wikipedia" && <p><a href={articleUrl} target="_blank" rel="noreferrer">Read on Wikipedia</a></p>}
        {place.id.startsWith("ofm-") && <p>Map listing; check current details before going.{place.sourceUrl && <> <a href={place.sourceUrl} target="_blank" rel="noreferrer">View source</a></>}</p>}
      </footer>
      {pile.element}
    </>
  );
}

// What you have done here: the visit to show (the ranked one, else the latest),
// its spot in your order, and your own photo of the place.
function visitsTo(place, stamps, outings, ranks) {
  const ids = new Set(atStamps(stamps, outings).filter((o) => o.status === "visited" && matchVisits([place], [o]).size).map((o) => o.id));
  const mine = outings.filter((o) => ids.has(o.id)).sort((a, b) => b.visitDate.localeCompare(a.visitDate) || b.updatedAt.localeCompare(a.updatedAt));
  if (!mine.length) return { visit: null, rank: 0, photo: "" };
  const rows = rankedVisits(ranks, outings, rankGroup(mine[0].place)), at = rows.findIndex((row) => ids.has(row.outing.id));
  return { visit: at < 0 ? mine[0] : rows[at].outing, rank: at + 1, photo: mine.find((o) => o.photos.length)?.photos[0] || "" };
}

// The name as large as the width lets it be.
function Name({ children }) {
  const head = useRef(null), [size, setSize] = useState(0);
  useLayoutEffect(() => {
    let live = true;
    const fit = () => {
      const pen = document.createElement("canvas").getContext("2d"), style = getComputedStyle(head.current);
      pen.font = `800 100px ${style.fontFamily}`;
      // Set in capitals, spaced as .set spaces them.
      const wide = (text) => pen.measureText(text).width / 100 + [...text].length * 0.035;
      const words = pieces(children).map(({ text, gap }) => ({ w: wide(text.toUpperCase()), gap }));
      if (live) setSize(fitName(words, wide(" "), head.current.clientWidth, { most: 78 }));
    };
    fit();
    document.fonts?.load("800 40px 'Big Shoulders Display'").then(fit, () => {});
    const observer = new ResizeObserver(fit);
    observer.observe(head.current);
    return () => { live = false; observer.disconnect(); };
  }, [children]);
  return <h1 ref={head} className="set place-name" style={{ fontSize: size || 46 }}>{children}</h1>;
}

// Your own photo of the place, or the one its list has with its one line of
// credit: author and licence for an openly licensed photo, the site it came
// from for a venue's own. No photo, or one that will not load, leaves nothing.
function Photo({ own, photo, name, children }) {
  const [failed, setFailed] = useState(false), credit = !own && photoCredit(photo);
  if (failed || (!own && !photo)) return children(null);
  return (
    <>
      <img className="place-photo" src={own || photo.card} crossOrigin={!own && photo.remoteKey ? "anonymous" : undefined} alt={own ? `Your photo of ${name}` : ""} decoding="async" onError={() => setFailed(true)} />
      {children(credit && (
        <p className="place-credit">
          Photo{photo.remoteKey ? " (cropped)" : ""}: {credit.href ? <a href={credit.href} target="_blank" rel="noreferrer">{credit.text}</a> : credit.text}
          {credit.licence && <>, {credit.licenceHref ? <a href={credit.licenceHref} target="_blank" rel="noreferrer">{credit.licence}</a> : credit.licence}</>}
        </p>
      ))}
    </>
  );
}
