// Every place the app knows in the open city, not only its list: search it, or
// go by kind. A few of each kind first, all of one when you ask for it. It says
// how far it reaches, as a downloaded guide stops a few km from the center.
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { byKind } from "../album/explore.js";
import { useApp } from "../app/AppContext";
import { targetHash } from "../app/routes";
import { count } from "../city/placeText.js";
import { awayText, usesMiles } from "../map/homeText.js";
import { findPlaces } from "../map/mapFilter.js";
import PlaceCard from "../place/PlaceCard";
import { Button, Icon } from "../ui";

const FEW = 4, PAGE = 40, MILE = 1.609344;

export default function Everything({ from, away }) {
  const { album, city, cityStatus, places, states, openPlace, navigate, retryCity } = useApp();
  const [kind, setKind] = useState(""), [query, setQuery] = useState(""), words = useDeferredValue(query.trim()), top = useRef(null);
  const listed = useMemo(() => new Set(album.stamps.map((place) => place.id)), [album.stamps]);
  const groups = useMemo(() => byKind(places, listed, from), [places, listed, from]);
  const found = useMemo(() => (words.length >= 2 ? findPlaces(places, words, { limit: places.length, listed }) : null), [places, words, listed]);
  const one = groups.find((group) => group.id === kind);
  const choose = (id) => { setKind(id); setQuery(""); top.current?.closest(".panel-scroll")?.scrollTo({ top: 0 }); };
  // "See all" goes with the group it stands on: on from the kind it chose.
  const seeAll = (id) => { choose(id); requestAnimationFrame(() => { const chip = top.current?.querySelector(".every-kinds [aria-pressed=true]"); chip?.focus({ preventScroll: true }); chip?.scrollIntoView({ inline: "center", block: "nearest" }); }); };
  // "" for a city whose places are all here, or not here yet.
  const miles = usesMiles(city, album.index), km = miles ? Math.max(1, Math.round(city.radiusKm / MILE)) * MILE : city.radiusKm, more = (city.areas?.length || 1) - 1;
  const reach = !city.nearby || cityStatus !== "ready" ? "" : more ? `the center and ${more} more ${more === 1 ? "area" : "areas"}` : `about ${awayText(km, miles)} around the center`;
  const row = (place, by) => <li key={place.id}><PlaceCard small place={place} state={states.get(place.id)} note={[by === "area" && (place.neighborhood || place.district), listed.has(place.id) && "On the list"].filter(Boolean).join(" · ")} why={by === "line"} away={away(place)} onOpen={openPlace} /></li>;
  const rows = (list) => <ul className="spots">{list.map((place) => row(place))}</ul>;
  return (
    <div ref={top} className="every">
      <div className="city-search">
        <Icon name="search" size={20} />
        <input type="search" className="input city-field" aria-label={`Find a place in ${city.name || album.name}`} placeholder="Search by name or kind" value={query} maxLength={100} autoComplete="off" enterKeyHint="search" onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="every-kinds" role="group" aria-label="Kind of place">
        {[{ id: "", label: "All" }, ...groups].map((group) => <button key={group.id} type="button" className="chip" aria-pressed={!found && kind === group.id} onClick={() => choose(group.id)}>{group.label}{group.places && <small>{count(group.places.length)}</small>}</button>)}
      </div>
      {reach && !found && <p className="note every-reach">Covers {reach}{album.status === "ready" && ", plus the well-known sights"}.</p>}
      {cityStatus === "loading" && <p className="empty-line" role="status">Finding more places.</p>}
      {cityStatus === "error" && <div className="empty" role="alert"><p>The places nearby didn't load, so most restaurants and bars are missing.</p><Button kind="plain" onClick={retryCity}>Try again</Button></div>}
      {found ? (found.length ? <Long key={words} list={found} rows={(list) => <ul className="spots">{list.map(({ place, by }) => row(place, by))}</ul>} /> : <div className="empty">
        <p>Nothing here for “{words}”.{reach && ` This covers ${reach}.`}</p>
        {reach && <Button kind="plain" onClick={() => navigate(targetHash("map", "all"))}>Search the map further out</Button>}
      </div>)
        : one ? <Long key={one.id} list={one.places} rows={rows} />
        : groups.map((group) => (
          <section key={group.id} aria-label={group.label}>
            <h2 className="group-title">{group.label}{group.places.length > FEW && <Button kind="text" aria-label={`See all ${count(group.places.length)} in ${group.label}`} onClick={() => seeAll(group.id)}>See all {count(group.places.length)}</Button>}</h2>
            {rows(group.places.slice(0, FEW))}
          </section>
        ))}
    </div>
  );
}

// A long list draws its next rows as you near the end of it.
function Long({ list, rows }) {
  const [shown, setShown] = useState(PAGE), end = useRef(null);
  useEffect(() => {
    if (!end.current) return;
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setShown((n) => n + PAGE); }, { root: end.current.closest(".panel-scroll"), rootMargin: "600px" });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [shown < list.length, shown]);
  return <>{rows(list.slice(0, shown))}{shown < list.length && <div ref={end} />}</>;
}
