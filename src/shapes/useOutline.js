import { useEffect, useState } from "react";
import { findOutline, readTile, unpackOutline } from "./outline.js";

// A place's outline as rings of metres. City lists carry theirs; any other
// place's is read from the map tile it stands on, once per session.
//   undefined while it is being looked up, null when the map has none or
//   cannot be reached
let template = null;
const tiles = new Map(), shapes = new Map();
async function getTile({ z, x, y }) {
  const key = `${z}/${x}/${y}`;
  if (!tiles.has(key)) {
    const job = (async () => {
      template ??= fetch("https://tiles.openfreemap.org/planet").then((r) => r.json()).then((info) => info.tiles[0]);
      const url = (await template).replace("{z}", z).replace("{x}", x).replace("{y}", y);
      const response = await fetch(url, { cache: "force-cache" });
      if (!response.ok && response.status !== 404) throw new Error("Tile unavailable");
      const body = response.ok ? await response.arrayBuffer() : null;
      return body?.byteLength ? readTile(body) : null;
    })();
    tiles.set(key, job);
    job.catch(() => { tiles.delete(key); template = null; });
    if (tiles.size > 40) tiles.delete(tiles.keys().next().value);
  }
  return tiles.get(key);
}
function known(place) {
  if (!place) return null;
  if (place.outline !== undefined) { if (!shapes.has(place.outline)) shapes.set(place.outline, unpackOutline(place.outline)); return shapes.get(place.outline); }
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return null;
  return shapes.get(place.id);
}
export default function useOutline(place) {
  const [failed, setFailed] = useState(""), [, look] = useState(0), rings = known(place);
  useEffect(() => {
    if (rings !== undefined || !place) return;
    let live = true;
    findOutline(place, place.category, getTile).then((found) => { shapes.set(place.id, found); if (live) look((n) => n + 1); }, () => { if (live) setFailed(place.id); });
    return () => { live = false; };
  }, [place?.id, rings === undefined]);
  return rings === undefined && place && failed === place.id ? null : rings;
}
