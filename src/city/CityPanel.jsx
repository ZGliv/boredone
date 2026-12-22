// The city panel: find a place here or a city anywhere, choose what the map
// shows, and go to another city. Full screen on a phone, a slab down the left
// edge on a desktop.
//   scope/setScope ("list" | "all"), filter/setFilter: the Map's; without
//   them that part is left out
//   onPlace(place): what a found place does; without it, its page opens
import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import Shape from "../shapes/Shape";
import MapCredit from "../album/MapCredit";
import { Button, Choice, Row, Sheet, Word } from "../ui";
import { KIND_FILTERS, NO_FILTER, STATE_FILTERS, filterCounts, filterPlaces, searchPlaces, showing } from "../map/mapFilter.js";
import { awayText, usesMiles } from "../map/homeText.js";
import { placeLine } from "./placeText.js";
import { photoCredit } from "./placePhotos.js";
import { validArticleUrl } from "./worldImagery.js";
import { loadDirectory, loadTowns, availableTowns, searchCityDirectories, nearbyCities, surpriseCities, cityLocationLabel, SMALL_TOWN_DOWNLOAD_MB } from "./worldCities.js";
import { albumPlaces, albumRowFor, stampVisits } from "../album/album.js";
import { cityOfVisit } from "../album/cities.js";
import { loadAlbum } from "../album/albumData.js";
import { normalizeName } from "../cityBoard.js";
import "./citySearch.css";

const AREAS = [{ id: "pittsburgh", label: "The city" }, { id: "pittsburgh-metro", label: "With the suburbs" }];
const sameName = (a, b) => normalizeName(a) === normalizeName(b);
// With a mouse the field is ready to type in; on a phone that would put the
// keyboard over the cities.
const typesAtOnce = () => matchMedia("(pointer: fine)").matches;

export default function CityPanel({ onClose, scope, setScope, filter = NO_FILTER, setFilter, onPlace }) {
  const { cityId, setCityId, places, states, album, openPlace } = useApp();
  const { cities, tally } = useYourCities();
  const [query, setQuery] = useState(""), [rows, setRows] = useState(null), [error, setError] = useState(""), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    loadDirectory().then((data) => { if (active) setRows(data); }, () => { if (active) setError("City search needs a connection. The cities below still work."); });
    return () => { active = false; };
  }, [attempt]);
  const [towns, setTowns] = useState(availableTowns), [townAttempt, setTownAttempt] = useState(0);
  const [townLoading, setTownLoading] = useState(false), [townError, setTownError] = useState("");
  useEffect(() => {
    if (!townAttempt) return;
    let active = true;
    setTownLoading(true); setTownError("");
    loadTowns().then((data) => { if (active) setTowns(data); }, () => {
      if (active) setTownError("Smaller towns didn't load. Connect and try again.");
    }).finally(() => { if (active) setTownLoading(false); });
    return () => { active = false; };
  }, [townAttempt]);
  // "around": towns near this one; "new": three cities somewhere else.
  const [more, setMore] = useState(""), [suggestions, setSuggestions] = useState([]);
  const suggest = () => {
    setSuggestions(surpriseCities(rows, [cityId, ...cities.map((city) => city.id), ...suggestions.map((city) => city.id)]));
    setMore("new");
  };
  const current = cities.find((city) => city.id === cityId), miles = usesMiles(current, album.index);
  const searching = query.trim().length >= 2;
  const nearby = useMemo(() => (more === "around" ? nearbyCities([rows, towns], current?.center) : []), [more, rows, towns, current?.center]);
  const results = useMemo(() => (searching && (rows || towns) ? searchCityDirectories([rows, towns], query) : []), [rows, towns, query, searching]);
  const found = useMemo(() => (searching ? searchPlaces(places, query, 6) : []), [places, query, searching]);

  // A city: how much of its list you have done, with the first of those places
  // under it, or how long the list is.
  const cityRow = (city, close, extra = "") => {
    const row = albumRowFor(city, album.index), own = row && sameName(row[1], city.name), been = tally(city);
    return <Row key={city.id} title={city.name} aria-current={city.id === cityId || undefined}
      detail={[cityLocationLabel(city) || (own && row[2]), city.id === cityId && "on the map now", extra, row && !own && `on the ${row[1]} list`].filter(Boolean).join(", ")}
      trail={been ? `${been.done} of ${been.total}` : own ? `${row[6]} places` : null}
      onClick={() => { setCityId(city); close(); }}>
      {been && <span className="city-been">{been.places.slice(0, 9).map((place) => <Shape key={place.id} place={place} state="done" size={24} />)}</span>}
    </Row>;
  };

  // The smaller towns are a download of their own, so you choose it.
  const smaller = towns ? null : <>
    <Word side="left" className="city-edge" disabled={townLoading} sub={townError ? undefined : `A ${SMALL_TOWN_DOWNLOAD_MB} MB download`} onClick={() => setTownAttempt((n) => n + 1)}>{townLoading ? "Loading smaller towns" : townError ? "Try smaller towns again" : "Add smaller towns"}</Word>
    {townError && <p className="city-note" role="alert">{townError}</p>}
  </>;

  const choice = setScope && album.stamps.length > 0 && places.length > album.stamps.length;
  const filters = setScope && setFilter && places.length > 0 && (scope === "all" || !album.stamps.length);
  return <Sheet label="Cities and places" onClose={onClose} className="city-panel">{(close) => <>
    <input type="search" className="city-field" aria-label={`Find a place in ${current?.name || "this city"}, or any city`} placeholder="Place or city" value={query} maxLength={100} autoComplete="off" enterKeyHint="search"
      data-autofocus={typesAtOnce() ? true : undefined} onChange={(event) => { setQuery(event.target.value); setMore(""); }} />
    {error && <p className="city-note" role="alert">{error}<button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button></p>}

    {searching ? <div aria-live="polite">
      {found.length > 0 && <section>
        <h2 className="t-caps">In {current?.name}</h2>
        {found.map((place) => <Row key={place.id} lead={<Shape place={place} state={states.get(place.id)} size={44} />} title={place.name} detail={placeLine(place)} onClick={() => { (onPlace || openPlace)(place); close(); }} />)}
      </section>}
      <section>
        <h2 className="t-caps">Cities</h2>
        {!rows && !error && <p className="city-note">Loading the cities</p>}
        {rows && !results.length && <p className="city-note">{towns ? "No city by that name. Try another spelling, or a bigger town nearby." : "No city by that name. It may be one of the smaller towns."}</p>}
        {results.map((city) => cityRow(city, close))}
        {rows && smaller}
      </section>
    </div> : <>
      {(choice || filters) && <section>
        <h2 className="t-caps">On the map</h2>
        <Filters {...{ choice, filters, scope, setScope, filter, setFilter }} onDone={close} />
      </section>}
      <section>
        <h2 className="t-caps">Your cities</h2>
        {cities.map((city) => cityRow(city, close))}
      </section>
      <div className="words city-more">
        {current && <Word disabled={!rows && !towns} aria-expanded={more === "around"} onClick={() => setMore(more === "around" ? "" : "around")}>Near {current.name}</Word>}
        <Word disabled={!rows} aria-expanded={more === "new"} onClick={suggest}>{more === "new" ? "Three others" : "Somewhere new"}</Word>
      </div>
      {more && <div aria-live="polite">
        {more === "around" ? nearby.map(({ city, distanceKm }) => cityRow(city, close, `${awayText(distanceKm, miles)} away`)) : suggestions.map((city) => cityRow(city, close))}
        {more === "around" && !nearby.length && <p className="city-note">No towns on record within {awayText(50, miles)}. Search for one by name.</p>}
        {more === "new" && !suggestions.length && <p className="city-note">No others left to suggest. Search for a city or a country.</p>}
        {more === "around" && smaller}
      </div>}
      {current?.cityPhoto && <CityPhoto city={current} />}
      <p className="city-note">City names: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>, CC BY 4.0.</p>
      <MapCredit className="city-note" />
    </>}
  </>}</Sheet>;
}

// What the map shows, one question to a line: your list or everything, and of
// everything, how wide, which kinds, and how you stand with it.
function Filters({ choice, filters, scope, setScope, filter, setFilter, onDone }) {
  const { places, states, cityId, setCityId } = useApp(), [asked, setAsked] = useState("");
  const counts = useMemo(() => filterCounts(places, states, filter), [places, states, filter]);
  const shown = useMemo(() => filterPlaces(places, states, filter).length, [places, states, filter]);
  // Only the kinds this city has.
  const kinds = useMemo(() => { const all = filterCounts(places).kinds; return KIND_FILTERS.filter((kind) => all[kind.id] > 0); }, [places]);
  const toggle = (id) => setFilter({ ...filter, kinds: !id ? [] : filter.kinds.includes(id) ? filter.kinds.filter((k) => k !== id) : [...filter.kinds, id] });
  const question = (id, label, options, value, choose, rest) => (
    <Choice label={label} options={options} value={value} open={asked === id} onOpen={(open) => setAsked(open ? id : "")} onChange={(next) => { choose(next); if (!Array.isArray(value)) setAsked(""); }} {...rest} />
  );
  return <>
    {choice && question("scope", "Show", [{ value: "list", label: "Your list" }, { value: "all", label: "Everything" }], scope, setScope)}
    {filters && <>
      {AREAS.some((area) => area.id === cityId) && question("area", "Area", AREAS.map(({ id, label }) => ({ value: id, label })), cityId, setCityId)}
      {question("kind", "Kind", [{ value: "", label: "Anything" }, ...kinds.map(({ id, label }) => ({ value: id, label, count: counts.kinds[id], disabled: !counts.kinds[id] && !filter.kinds.includes(id) }))],
        filter.kinds.length ? filter.kinds : [""], toggle, { answer: kinds.filter((kind) => filter.kinds.includes(kind.id)).map((kind) => kind.label).join(", ") || "Anything" })}
      {question("state", "Which", STATE_FILTERS.map(({ id, label }) => ({ value: id, label, count: counts.states[id] })), filter.state, (state) => setFilter({ ...filter, state }))}
      <Button className="city-show" disabled={!shown} onClick={onDone}>{shown ? `Show ${showing(shown, filter)}` : "Nothing like that here"}</Button>
    </>}
  </>;
}

// The open city, then the ones you have been to, then the rest you opened.
// tally(city): {done, total, places you have been to} on its list, once you
// have been to one there.
function useYourCities() {
  const { cities, cityId, album, done, outings } = useApp();
  const been = useMemo(() => new Map(done.map((o) => cityOfVisit(o, album.index)?.row).filter(Boolean).map((row) => [row[0], row])), [done, album.index]);
  const [lists, setLists] = useState(() => new Map());
  useEffect(() => {
    let live = true;
    // A list that can't load leaves its city without a count.
    Promise.all([...been.keys()].filter((id) => id !== album.id).map((id) => loadAlbum(id).then((file) => [id, file], () => null)))
      .then((files) => { if (live) setLists(new Map(files.filter(Boolean))); });
    return () => { live = false; };
  }, [been, album.id]);
  const counts = useMemo(() => {
    const all = new Map([...lists].map(([id, file]) => { const list = albumPlaces(file, album.swaps[id]), visits = stampVisits(list, outings); return [id, { places: list.filter((p) => visits.has(p.id)), total: list.length }]; }));
    all.set(album.id, { places: album.stamps.filter((p) => album.visits.has(p.id)), total: album.stamps.length });
    return all;
  }, [lists, album, outings]);
  const tally = (city) => {
    const own = counts.get(city.id === cityId ? album.id : albumRowFor(city, album.index)?.[0]);
    return own?.places.length ? { ...own, done: own.places.length } : null;
  };
  const all = useMemo(() => {
    const listed = new Set(cities.map((city) => albumRowFor(city, album.index)?.[0]));
    const others = [...been.values()].filter((row) => !listed.has(row[0])).map((row) => ({ id: `geonames-${row[7]}`, name: row[1], detail: [row[2], row[3]].filter(Boolean).join(", "), center: { lat: row[4], lng: row[5] }, radiusKm: 3, nearby: true }));
    const rank = (city) => (city.id === cityId ? Infinity : tally(city)?.done || 0);
    // Pittsburgh and its suburbs are one city with two rings ("Area" above).
    const own = cities.filter((city) => !AREAS.some((area) => area.id === city.id) || city.id === (AREAS.some((area) => area.id === cityId) ? cityId : AREAS[0].id));
    return [...own, ...others].map((city) => [rank(city), city]).sort((a, b) => (a[0] === b[0] ? 0 : b[0] - a[0])).map(([, city]) => city);
  }, [cities, cityId, been, counts, album.index]);
  return { cities: all, tally };
}

function CityPhoto({ city }) {
  const photo = city.cityPhoto, credit = photoCredit({ kind: "licensed", credit: photo }), articleUrl = validArticleUrl(photo.articleUrl);
  const [failed, setFailed] = useState(null);
  if (failed === photo.url) return null;
  return <figure className="city-photo"><img src={photo.url} crossOrigin="anonymous" alt={city.name} onError={() => setFailed(photo.url)} />
    <figcaption>Photo (cropped): <a href={credit.href} target="_blank" rel="noreferrer">{credit.text}</a>{credit.licence && <>, {credit.licenceHref ? <a href={credit.licenceHref} target="_blank" rel="noreferrer">{credit.licence}</a> : credit.licence}</>}.
      {articleUrl && <> <a href={articleUrl} target="_blank" rel="noreferrer">{city.name} on Wikipedia</a></>}
    </figcaption>
  </figure>;
}
