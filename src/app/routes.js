import { localDate, MAX_BACKUP_BYTES } from "../model.js";

// The three tabs, then the pages inside the Passport. Old links still land.
export const TABS = [
  ["map", "Map", "map"],
  ["list", "List", "list"],
  ["passport", "Passport", "passport"],
];
export const PAGES = [...TABS.map((tab) => tab[0]), "pile", "journal", "settings"];
const OLD = { find: "map", board: "list", plans: "journal", memories: "journal" };
// The tab a page belongs to.
export const tabOf = (page) => (TABS.some((tab) => tab[0] === page) ? page : "passport");
// "#pile/<id>" lands on Saved with <id> as its target (a place on the Map or
// the List, a save on Saved, a visit in the Journal).
export function pageFromHash(hash = location.hash) {
  const value = hash.slice(1).split("/")[0];
  return PAGES.includes(value) ? value : OLD[value] || "map";
}
export function hashTarget(hash = location.hash) {
  const [, id = ""] = hash.slice(1).split(/\/(.*)/s);
  try { return decodeURIComponent(id); } catch { return ""; }
}
export const targetHash = (page, id) => `${page}/${encodeURIComponent(id)}`;
export function download(data,limit=MAX_BACKUP_BYTES,filename=`boredone-backup-${localDate()}.json`) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  if (blob.size > limit)
    throw new Error(
      `Backup is over ${limit/1024/1024} MB. Nothing changed.`,
    );
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// Google Maps link that opens the place itself. The name carries the search
// and the coordinates only centre it, so Maps shows the business card (and
// the right branch of a chain) instead of an anonymous dropped pin.
export function directions(place) {
  const name = String(place.name || "").trim();
  const address = String(place.address || "").trim();
  const hasSpot = Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lng)) && place.lat != null && place.lng != null;
  if (name && hasSpot) {
    const at = (value) => Number(Number(value).toFixed(5));
    const query = encodeURIComponent(address ? `${name}, ${address}` : name);
    return `https://www.google.com/maps/search/${query}/@${at(place.lat)},${at(place.lng)},17z`;
  }
  const query = hasSpot ? `${place.lat},${place.lng}` : [name, address].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
