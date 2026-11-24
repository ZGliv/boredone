import React, { useMemo } from "react";
import { count } from "../city/placeText";
import { Button, Icon, Sheet } from "../ui";
import { KIND_FILTERS, NO_FILTER, STATE_FILTERS, filterCounts, filterPlaces, isFiltered } from "./mapFilter.js";

// What the map shows: your state with a place (one of All, Done, On pile,
// Not yet) and any kinds of place. It filters as you tap; each chip carries
// the count it would leave.
//   places, states: the city's; filter: {kinds, state}; onChange(filter)
export default function MapFilterSheet({ places, states, filter, onChange, onClose }) {
  const counts = useMemo(() => filterCounts(places, states, filter), [places, states, filter]);
  const shown = useMemo(() => filterPlaces(places, states, filter).length, [places, states, filter]);
  // Only the kinds this city has.
  const kinds = useMemo(() => { const all = filterCounts(places).kinds; return KIND_FILTERS.filter((kind) => all[kind.id] > 0); }, [places]);
  const toggle = (id) => onChange({ ...filter, kinds: filter.kinds.includes(id) ? filter.kinds.filter((k) => k !== id) : [...filter.kinds, id] });
  return (
    <Sheet title="Filter" onClose={onClose} className="map-filter-sheet">
      {(close) => (
        <>
          <h3 className="t-caps" id="map-filter-state">Show</h3>
          <div className="map-chips map-chips-state" role="radiogroup" aria-labelledby="map-filter-state">
            {STATE_FILTERS.map((state) => (
              <button key={state.id} type="button" role="radio" aria-checked={filter.state === state.id} className={`map-chip map-chip-${state.id}`}
                onClick={() => onChange({ ...filter, state: state.id })}>
                <span>{state.label}</span><span className="map-chip-n t-tab">{count(counts.states[state.id])}</span>
              </button>
            ))}
          </div>
          <h3 className="t-caps" id="map-filter-kinds">Kinds</h3>
          <div className="map-chips" role="group" aria-labelledby="map-filter-kinds">
            {kinds.map((kind) => (
              <button key={kind.id} type="button" aria-pressed={filter.kinds.includes(kind.id)} className="map-chip"
                disabled={!counts.kinds[kind.id] && !filter.kinds.includes(kind.id)} onClick={() => toggle(kind.id)}>
                <Icon name={kind.icon} size={16} /><span>{kind.label}</span><span className="map-chip-n t-tab">{count(counts.kinds[kind.id])}</span>
              </button>
            ))}
          </div>
          <div className="map-filter-actions">
            <Button variant="text" disabled={!isFiltered(filter)} onClick={() => onChange(NO_FILTER)}>Reset</Button>
            <Button variant="primary" onClick={close}>{shown === 1 ? "Show 1 place" : `Show ${count(shown)} places`}</Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
