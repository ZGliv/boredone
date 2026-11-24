import React, { useId, useMemo, useRef, useState } from "react";
import { placeLine } from "../city/placeText";
import { Icon, PlaceThumb, Row, Sheet } from "../ui";
import { filterPlaceNames, splitPlaces } from "./boardView";

const GROUPS = [["done", "Done"], ["pile", "On your pile"], ["rest", "Not yet"]];

// The places in one set, neighbourhood or kind, each with its photo tile.
// A row opens it on the Map.
export default function PlaceListSheet({ title, places, states, count, onOpen, onClose }) {
  const [query,setQuery]=useState('');
  const input=useRef(null),inputId=useId();
  const filtered=useMemo(()=>filterPlaceNames(places,query),[places,query]);
  const split=useMemo(()=>splitPlaces(filtered,states),[filtered,states]);
  return (
    <Sheet title={title} onClose={onClose} className="place-list" headerExtra={<span className="place-list-count t-tab">{count}</span>}>
      {places.length > 12 && <div className="place-list-search">
        <label htmlFor={inputId}>Search these places</label>
        <div className="place-list-search-field">
          <input ref={input} id={inputId} type="search" autoComplete="off" maxLength={100} placeholder="Name or part of a name" value={query} onChange={event=>setQuery(event.target.value)} />
          {query && <button type="button" aria-label="Clear place search" onClick={()=>{setQuery('');input.current?.focus();}}><Icon name="close" size={18} /></button>}
        </div>
        {query.trim() && <p role="status">{filtered.length ? `${filtered.length} of ${places.length} names match` : 'No names match in this list. Try another spelling or clear the search.'}</p>}
      </div>}
      {GROUPS.map(([key, label]) => split[key].length > 0 && (
        <section key={key} className={`place-list-group place-list-${key}`}>
          <h3 className="t-caps place-list-label">{label}<span className="t-tab">{split[key].length}</span></h3>
          {split[key].map((place) => (
            <Row key={place.id} lead={<PlaceThumb place={place} state={states.get(place.id)} />} title={place.name}
              detail={placeLine(place)} onClick={() => onOpen(place)} />
          ))}
        </section>
      ))}
    </Sheet>
  );
}
