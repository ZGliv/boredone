// The city panel: go to another city, or find a place in this one; on the map
// page also choose what the map shows. A sheet on a phone, a card down the left
// side on a wide screen.
//   scope/setScope ("list" | "all"), filter/setFilter: the Map's; without
//   them that part is left out
//   onPlace(place): what a found place does; without it, its page opens
import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import MapCredit from "../album/MapCredit";
import PlaceThumb from "../place/PlaceThumb";
import { Button, Choice, Icon, Row, SegmentedControl, Sheet } from "../ui";
import { KIND_FILTERS, NO_FILTER, STATE_FILTERS, filterCounts, filterPlaces, findPlaces, showing } from "../map/mapFilter.js";
import { awayText, usesMiles } from "../map/homeText.js";
import { placeLine } from "./placeText.js";
import { photoCredit } from "./placePhotos.js";
import { validArticleUrl } from "./worldImagery.js";
import { loadDirectory, loadTowns, availableTowns, closeCities, findCities, cityFromList, nearbyCities, surpriseCities, cityLocationLabel, SMALL_TOWN_DOWNLOAD_MB } from "./worldCities.js";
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
  // The cities with a list are here already; the rest join them once loaded.
  const results = useMemo(() => (searching ? findCities([rows, towns], album.index, query) : []), [rows, towns, album.index, query, searching]);
  const listed = useMemo(() => new Set(album.stamps.map((place) => place.id)), [album.stamps]);
  // "Erie" is a city; Lisbon's Boulangerie is not what was meant.
  const found = useMemo(() => (searching ? findPlaces(places, query, { limit: 6, listed }).filter((hit) => !results.length || hit.by !== "middle").map((hit) => hit.place) : []), [places, query, searching, listed, results]);
  const nothing = searching && (!!rows || !!error) && !results.length && !found.length;
  const near = useMemo(() => (nothing ? closeCities([rows, towns], album.index, query) : []), [nothing, rows, towns, album.index, query]);

  // A city: how much of its list you have done, or how long the list is.
  const cityRow = (city, close, extra = "") => {
    const row = albumRowFor(city, album.index), own = row && sameName(row[1], city.name), been = tally(city), here = city.id === cityId;
    const count = been ? `${been.done} of ${been.total}` : own ? `${row[6]} places` : null;
    return <li key={city.id}><Row title={city.name} aria-current={here || undefined}
      detail={[extra || cityLocationLabel(city) || (own && row[2]), row && !own && `on the ${row[1]} list`].filter(Boolean).join(", ")}
      trail={count || here ? <>{count}{here && <Icon name="check" size={20} />}</> : null}
      onClick={() => { setCityId(city); close(); }} /></li>;
  };

  // Under the cities, unless there is no city by that name.
  const inCity = (close) => found.length > 0 && <section>
    <h3 className="group-title">In {current?.name}</h3>
    <ul className="rows">{found.map((place) => <li key={place.id}><Row lead={<PlaceThumb place={place} state={states.get(place.id)} size={44} />} title={place.name} detail={placeLine(place)} onClick={() => { (onPlace || openPlace)(place); close(); }} /></li>)}</ul>
  </section>;

  // The smaller towns are a download of their own, so you choose it.
  const smaller = towns ? null : <>
    <Button kind="plain" className="wide" disabled={townLoading} onClick={() => setTownAttempt((n) => n + 1)}>{townLoading ? "Loading smaller towns" : townError ? "Try smaller towns again" : `Add smaller towns (${SMALL_TOWN_DOWNLOAD_MB} MB download)`}</Button>
    {townError && <p className="error-line" role="alert">{townError}</p>}
  </>;

  const choice = setScope && album.stamps.length > 0 && places.length > album.stamps.length;
  const filters = setScope && setFilter && places.length > 0 && (scope === "all" || !album.stamps.length);
  return <Sheet title="Change city" onClose={onClose} className="city-panel">{(close) => <>
    <div className="city-search">
      <Icon name="search" size={20} />
      <input type="search" className="input city-field" aria-label={`Find a city, or a place in ${current?.name || "this city"}`} placeholder="Find a city or a place" value={query} maxLength={100} autoComplete="off" enterKeyHint="search"
        data-autofocus={typesAtOnce() ? true : undefined} onChange={(event) => { setQuery(event.target.value); setMore(""); }} />
    </div>
    {error && <div className="city-error" role="alert"><p className="error-line">{error}</p><Button kind="plain" onClick={() => setAttempt((n) => n + 1)}>Try again</Button></div>}

    {searching ? <div className="city-found" aria-live="polite">
      {!results.length && inCity(close)}
      <section>
        <h3 className="group-title">Cities</h3>
        {near.length > 0 && <p className="city-none">Did you mean {near.length === 1 ? `${near[0].name}?` : "one of these?"}</p>}
        {(rows || error) && !results.length && !near.length && <p className="city-none">{!rows ? "No city by that name among the ones with a list." : towns ? "No city by that name. Try another spelling, or a bigger town nearby." : "No city by that name. It may be one of the smaller towns."}</p>}
        <ul className="rows">{(results.length ? results : near).map((city) => cityRow(city, close))}</ul>
        {!rows && !error && <p className="city-none" role="status">{results.length ? "Loading more cities" : "Loading the cities"}</p>}
        {rows && smaller}
      </section>
      {results.length > 0 && inCity(close)}
    </div> : <>
      <section>
        <h3 className="group-title">Your cities</h3>
        <ul className="rows">{cities.map((city) => cityRow(city, close))}</ul>
      </section>
      <section>
        <div className="actions">
          {current && <Button kind="plain" disabled={!rows && !towns} aria-expanded={more === "around"} onClick={() => setMore(more === "around" ? "" : "around")}>Near {current.name}</Button>}
          <Button kind="plain" disabled={!rows} aria-expanded={more === "new"} onClick={suggest}>{more === "new" ? "Three others" : "Somewhere new"}</Button>
        </div>
        {more && <div aria-live="polite">
          <ul className="rows">{more === "around" ? nearby.map(({ city, distanceKm }) => cityRow(city, close, `${awayText(distanceKm, miles)} away`)) : suggestions.map((city) => cityRow(city, close))}</ul>
          {more === "around" && !nearby.length && <p className="city-none">No towns on record within {awayText(50, miles)}. Search for one by name.</p>}
          {more === "new" && !suggestions.length && <p className="city-none">No others left to suggest. Search for a city or a country.</p>}
          {more === "around" && smaller}
        </div>}
      </section>
      {(choice || filters) && <section className="city-map">
        <h3 className="group-title">On the map</h3>
        <Filters {...{ choice, filters, scope, setScope, filter, setFilter }} onDone={close} />
      </section>}
      {current?.cityPhoto && <CityPhoto city={current} />}
      <div>
        <p className="note">City names: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>, CC BY 4.0.</p>
        <MapCredit className="note" />
      </div>
    </>}
  </>}</Sheet>;
}

// What the map shows: your list or everything, and of everything, how wide,
// which kinds, and how you stand with it.
function Filters({ choice, filters, scope, setScope, filter, setFilter, onDone }) {
  const { places, states, ready, cityId, setCityId } = useApp();
  const counts = useMemo(() => filterCounts(places, states, filter), [places, states, filter]);
  const shown = useMemo(() => filterPlaces(places, states, filter).length, [places, states, filter]);
  // Only the kinds this city has.
  const kinds = useMemo(() => { const all = filterCounts(places).kinds; return KIND_FILTERS.filter((kind) => all[kind.id] > 0); }, [places]);
  const toggle = (id) => setFilter({ ...filter, kinds: !id ? [] : filter.kinds.includes(id) ? filter.kinds.filter((k) => k !== id) : [...filter.kinds, id] });
  return <>
    {choice && <SegmentedControl label="What the map shows" options={[{ value: "list", label: "The list" }, { value: "all", label: "Everything" }]} value={scope} onChange={setScope} />}
    {filters && <>
      {AREAS.some((area) => area.id === cityId) && <Choice label="Area" options={AREAS.map(({ id, label }) => ({ value: id, label }))} value={cityId} onChange={setCityId} />}
      <Choice label="Kind of place" options={[{ value: "", label: "Anything" }, ...kinds.map(({ id, label }) => ({ value: id, label, count: counts.kinds[id], disabled: !counts.kinds[id] && !filter.kinds.includes(id) }))]} value={filter.kinds.length ? filter.kinds : [""]} onChange={toggle} />
      <Choice label="Been or not" options={STATE_FILTERS.map(({ id, label }) => ({ value: id, label, count: ready || id === "all" ? counts.states[id] : null }))} value={filter.state} onChange={(state) => setFilter({ ...filter, state })} />
      <Button className="wide" disabled={!shown} onClick={onDone}>{shown ? `Show ${showing(shown, filter)}` : "Nothing like that here"}</Button>
    </>}
  </>;
}

// The open city, then the ones you have been to, then the rest you opened.
// tally(city): {done, total} of its list, once you have been to one there.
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
    const all = new Map([...lists].map(([id, file]) => { const list = albumPlaces(file, album.swaps[id]), visits = stampVisits(list, outings); return [id, { done: list.filter((p) => visits.has(p.id)).length, total: list.length }]; }));
    all.set(album.id, { done: album.stamps.filter((p) => album.visits.has(p.id)).length, total: album.stamps.length });
    return all;
  }, [lists, album, outings]);
  const tally = (city) => {
    const own = counts.get(city.id === cityId ? album.id : albumRowFor(city, album.index)?.[0]);
    return own?.done ? own : null;
  };
  const all = useMemo(() => {
    const listed = new Set(cities.map((city) => albumRowFor(city, album.index)?.[0]));
    const others = [...been.values()].filter((row) => !listed.has(row[0])).map((row) => cityFromList(row, album.index));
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
  return <figure className="photo city-photo"><div className="photo-frame"><img src={photo.url} crossOrigin="anonymous" alt={city.name} onError={() => setFailed(photo.url)} /></div>
    <figcaption>Photo (cropped): <a href={credit.href} target="_blank" rel="noreferrer">{credit.text}</a>{credit.licence && <>, {credit.licenceHref ? <a href={credit.licenceHref} target="_blank" rel="noreferrer">{credit.licence}</a> : credit.licence}</>}.
      {articleUrl && <> <a href={articleUrl} target="_blank" rel="noreferrer">{city.name} on Wikipedia</a></>}
    </figcaption>
  </figure>;
}
