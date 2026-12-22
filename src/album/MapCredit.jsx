import React from "react";

// Whose map it is, on every page that shows it.
export default function MapCredit({ className = "map-page-note" }) {
  return <p className={className}><span>Map: <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>, <a href="https://www.openmaptiles.org" target="_blank" rel="noreferrer">© OpenMapTiles</a>, </span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap<span> contributors</span></a></p>;
}
