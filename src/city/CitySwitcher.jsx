import React, { useEffect, useMemo, useState } from "react";
import { Icon, PlaceThumb, Row, Sheet } from "../ui";
import { searchPlaces } from "../map/mapFilter.js";
import { placeLine } from "./placeText.js";
import { photoCredit } from './placePhotos.js';
import { validArticleUrl } from './worldImagery.js';
import { loadDirectory, loadTowns, availableTowns, searchCityDirectories, nearbyCities, surpriseCities, cityLocationLabel, SMALL_TOWN_DOWNLOAD_MB } from './worldCities.js';
import { albumRowFor } from '../album/album.js';
import { normalizeName } from '../cityBoard.js';
import { loadAlbumIndex } from '../album/albumData.js';
import './citySearch.css';

export default function CitySwitcher({ cities, cityId, onChange, onOpen, className = "" }) {
  const [open, setOpen] = useState(false);
  const current = cities.find((city) => city.id === cityId);
  return <>
    <button type="button" className={`city-switcher ${className}`} aria-haspopup="dialog" onClick={() => { setOpen(true); onOpen?.(); }}>
      <span>{current?.name}</span>{current?.cityPhoto && <img className="city-cover-thumb" src={current.cityPhoto.url} crossOrigin="anonymous" alt="" />}<Icon name="down" size={18} />
    </button>
    {open && <CitySearch cities={cities} cityId={cityId} onChange={onChange} onClose={() => setOpen(false)} />}
  </>;
}

const sameName = (a, b) => normalizeName(a) === normalizeName(b);

// The city sheet. Given `places` (the Map's search), it also finds places in
// the current city by name: onPlace(place) picks one; states colours their thumbs.
export function CitySearch({ cities, cityId, onChange, onClose, places = null, states = null, onPlace }) {
  const [query, setQuery] = useState(''), [rows, setRows] = useState(null), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    loadDirectory().then(data => { if (active) setRows(data); }, () => { if (active) setError('City search is unavailable. Available guides still work; other cities need a connection.'); });
    return () => { active = false; };
  }, [attempt]);
  const [albums, setAlbums] = useState(null);
  useEffect(() => { let live = true; loadAlbumIndex().then(rows => { if (live) setAlbums(rows); }, () => {}); return () => { live = false; }; }, []);
  // What you get for picking a city: the size of its album.
  const offer = city => { const row = albumRowFor(city, albums); return row ? (sameName(row[1], city.name) ? `${row[6]} stamps` : `On the ${row[1]} list`) : albums ? 'Short list from the map' : ''; };
  const [towns, setTowns] = useState(availableTowns), [townAttempt, setTownAttempt] = useState(0);
  const [townLoading, setTownLoading] = useState(false), [townError, setTownError] = useState('');
  useEffect(() => {
    if (!townAttempt) return;
    let active = true;
    setTownLoading(true); setTownError('');
    loadTowns().then(data => { if (active) setTowns(data); }, () => {
      if (active) setTownError('Smaller towns could not load. Standard city search still works. Connect and try again.');
    }).finally(() => { if (active) setTownLoading(false); });
    return () => { active = false; };
  }, [townAttempt]);
  const [around,setAround]=useState(false);
  const [somewhere,setSomewhere]=useState(false), [suggestions,setSuggestions]=useState([]);
  const suggest = () => {
    setSuggestions(surpriseCities(rows, [cityId, ...cities.map(city=>city.id), ...suggestions.map(city=>city.id)]));
    setSomewhere(true); setAround(false);
  };
  const current=cities.find(city=>city.id===cityId);
  const searching = query.trim().length >= 2;
  const nearby=useMemo(()=>around?nearbyCities([rows,towns],current?.center):[],[around,rows,towns,current?.center]);
  const results = useMemo(() => searching && (rows || towns) ? searchCityDirectories([rows, towns], query) : [], [rows, towns, query, searching]);
  const found = useMemo(() => places && searching ? searchPlaces(places, query, 6) : [], [places, query, searching]);
  const choose = city => { onChange(city); onClose(); };
  return <Sheet title={places ? "Search" : "Explore a city"} onClose={onClose} className="city-search">
    <label className="city-search-label" htmlFor="city-search">{places ? `Find a place in ${current?.name || "this city"}, or a city` : "Find a city worldwide"}</label>
    <input id="city-search" type="search" value={query} maxLength={100} placeholder={places ? "Place or city" : "City, state, region or country"} data-autofocus={places ? true : undefined} onChange={event => { setQuery(event.target.value); setAround(false); setSomewhere(false); }} autoComplete="off" />
    {found.length > 0 && <section className="city-search-places" aria-label={`Places in ${current?.name || "this city"}`}>
      <h3 className="t-caps">In {current?.name}</h3>
      {found.map(place => <Row key={place.id} lead={<PlaceThumb place={place} state={states?.get(place.id)} size={40} />} title={place.name} detail={placeLine(place)} onClick={() => { onPlace?.(place); onClose(); }} />)}
      <h3 className="t-caps">Cities</h3>
    </section>}
    <p className="city-search-note">Every city has a list to finish. Bigger cities have up to 50 stamps, small towns fewer.</p>
    {error && <p className="page-status" role="alert">{error}<button onClick={() => setAttempt(n => n + 1)}>Retry</button></p>}
    {!searching && <div className="town-search-option city-browse-options">
      {current && <button type="button" disabled={!rows && !towns} aria-expanded={around} aria-controls="nearby-city-results" onClick={()=>{setAround(value=>!value);setSomewhere(false);}}>{around ? 'Show recent cities' : `Explore around ${current.name}`}</button>}
      <button type="button" disabled={!rows} aria-expanded={somewhere} aria-controls="new-city-results" onClick={suggest}>{somewhere ? suggestions.length === 3 ? 'Try another three' : 'Try other places' : 'Somewhere new'}</button>
    </div>}
    {!searching && !around && !somewhere && current?.cityPhoto && <CityPhoto city={current} />}
    {searching ? <div aria-live="polite">
      {!rows && !error && <p className="page-status">Loading city search…</p>}
      {rows && !results.length && <p className="page-status">{towns ? 'No matches found. Try another spelling, region or nearby town.' : 'No matching cities in the standard search.'}</p>}
      {results.map(city => <Row key={city.id} title={city.name} detail={[city.detail, offer(city)].filter(Boolean).join(' · ')} onClick={() => choose(city)} />)}
      {!towns && rows && <div className="town-search-option">
        <button type="button" disabled={townLoading} onClick={() => setTownAttempt(n => n + 1)}>{townLoading ? 'Loading smaller towns…' : townError ? 'Retry smaller towns' : 'Search smaller towns'}</button>
        <p className="city-search-note">About {SMALL_TOWN_DOWNLOAD_MB} MB to download. Adds smaller towns worldwide; coverage varies.</p>
        {townError && <p className="page-status" role="alert">{townError}</p>}
      </div>}
      {towns && <p className="city-search-note">Smaller towns included.</p>}
    </div> : somewhere ? <div id="new-city-results" aria-live="polite">
      <p className="city-search-note">{suggestions.length ? <>{suggestions.length === 3 ? 'Three places to explore' : `${suggestions.length} ${suggestions.length === 1 ? 'place' : 'places'} to explore`}. Pick one to open its list.</> : 'No other places found in the loaded directory.'}</p>
      {suggestions.map(city=><Row key={city.id} title={city.name} detail={[cityLocationLabel(city), offer(city)].filter(Boolean).join(' · ')} onClick={()=>choose(city)} />)}
      {!suggestions.length && <p className="page-status">Try searching a city or country instead.</p>}
      <div className="town-search-option"><button type="button" onClick={()=>setSomewhere(false)}>Show recent cities</button></div>
    </div> : around ? <div id="nearby-city-results" aria-live="polite">
      <p className="city-search-note">Around {current?.name} · 5–50 km in a straight line.</p>
      {nearby.map(({city,distanceKm})=><Row key={city.id} title={city.name} detail={`${city.detail} · ${distanceKm.toFixed(1)} km away`} onClick={()=>choose(city)} />)}
      {!nearby.length && <p className="page-status">No locations found 5–50 km from here in the loaded directory. Try searching a region or another city.</p>}
    </div> : <>
      {cities.map(city => <Row key={city.id} title={city.name} detail={[city.detail, offer(city)].filter(Boolean).join(' · ')} aria-current={city.id === cityId || undefined}
        trail={city.id === cityId ? <Icon name="check" size={20} className="city-current" label="Current city" /> : null} onClick={() => choose(city)} />)}
      {cities.some(city=>city.nearby) && <p className="city-search-note">Up to 8 downloaded guides are kept on this device; larger guides may reduce that number. Saved places stay in your journal.</p>}
      <p className="city-search-note">{towns ? "Search includes cities and smaller towns." : `Search covers ${rows ? rows.length.toLocaleString() : "70,000+"} cities and towns. Search smaller towns for more locations.`} Some settlements may be missing. City names: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>.</p>
    </>}
  </Sheet>;
}

function CityPhoto({city}) {
  const photo=city.cityPhoto,credit=photoCredit({kind:'licensed',credit:photo}),articleUrl=validArticleUrl(photo.articleUrl);
  const [failed,setFailed]=useState(null);
  if(failed===photo.url)return null;
  return <figure className="city-overview"><img src={photo.url} crossOrigin="anonymous" alt={`${city.name} city view`} onError={()=>setFailed(photo.url)} />
    <figcaption>{city.name} · city view (cropped). <a href={credit.href} target="_blank" rel="noreferrer">{credit.text}</a>{credit.licence && <> · {credit.licenceHref ? <a href={credit.licenceHref} target="_blank" rel="noreferrer">{credit.licence}</a> : credit.licence}</>}
      {articleUrl && <p className="city-search-note"><a href={articleUrl} target="_blank" rel="noreferrer">Read about {city.name} on Wikipedia</a></p>}
    </figcaption>
  </figure>;
}
