// A friend's list, opened from its link: read out of the address, and its city
// opened behind it. App holds this, because a link followed into a closed app
// has to be read before the first city loads.
import { useCallback, useEffect, useState } from "react";
import { albumRowFor } from "../album/album.js";
import { loadAlbumIndex } from "../album/albumData.js";
import { hashTarget, pageFromHash } from "../app/routes.js";
import { packById } from "../city/packs.js";
import { hasChosen } from "../city/useCityData.js";
import { validCity } from "../city/worldCities.js";
import { townOf } from "../place/looks.js";
import { unpack, whose } from "./link.js";

// The list, with the name of its city: {by, rows, name, list + index or city}.
async function open(link) {
  const list = await unpack(link);
  if (list.city) return { ...list, name: list.city.name };
  const index = await loadAlbumIndex(), row = index.find((r) => r[0] === list.list);
  // A city that has got its list since this version.
  if (!row) throw Object.assign(new Error("newer"), { why: "newer" });
  return { ...list, name: row[1], index };
}

// The link you are at: in the address, or for a place opened from the list in
// its step in the history. Null anywhere else.
export const linkHere = () => (pageFromHash() === "with" ? hashTarget() : history.state?.list ?? null);

//   status    "reading" | "open" | "damaged" | "newer" | "old" (browser) | "failed"
//   list      what is in it, once open; title: "Zack's Pittsburgh"
//   waiting   no city is to load before this one is known; release() ends that
export function useFriendList() {
  // The link last followed, null before the first. It is state, never read from
  // the address while drawing: React may drop a drawing, and the link with it.
  const [text, setText] = useState(linkHere), [read, setRead] = useState({ text: null }), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const sync = () => { const link = linkHere(); if (link != null) setText(link); };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [waiting, setWaiting] = useState(() => pageFromHash() === "with"), release = useCallback(() => setWaiting(false), []);
  useEffect(() => {
    if (text == null) return;
    let live = true;
    setRead({ text: null });
    open(text).then((list) => { if (live) setRead({ text, status: "open", list }); }, (error) => { if (live) { setRead({ text, status: error.why || "failed" }); release(); } });
    return () => { live = false; };
  }, [text, attempt]);
  const now = read.text === text ? read : { status: "reading" }, list = now.list || null;
  return { status: now.status, list, title: list ? whose(list.by, list.name) : "A friend's list", waiting, release, retry: () => setAttempt((n) => n + 1) };
}

// The city you chose, while one a link opened stands in its place: {city,
// chosen: by you, to: the id of the one the link opened}. Kept beside the open
// city, as a link followed from a chat often comes up in a new tab.
const BEFORE = "boredone.city.before";
function readBefore() {
  try { const it = JSON.parse(localStorage.getItem(BEFORE)); return it?.to && (packById(it.city?.id) || validCity(it.city)) ? it : null; } catch { return null; }
}
function writeBefore(it) { try { if (it) localStorage.setItem(BEFORE, JSON.stringify(it)); else localStorage.removeItem(BEFORE); } catch { /* Then only until a reload. */ } }

// Opens the list's city, once each time you come to the list, so you can still
// go to another from there. on: the list is the page. Returns the city you had
// chosen before ({city, chosen}), or null when it is the open one.
export function useListCity({ list, release }, { city, cities, cityId, setCityId }, on) {
  const [before, setBefore] = useState(readBefore), keep = (it) => { setBefore(it); writeBefore(it); };
  // You have gone to another yourself.
  useEffect(() => { if (before && before.to !== cityId) keep(null); }, [cityId]);
  useEffect(() => {
    if (!list) return;
    if (!on) { release(); return; }
    const to = list.city || townOf({ place: { id: `al:${list.list}:` } }, { index: list.index, cities })?.city;
    // Two areas can share one list, and then the open one will do.
    const there = list.city ? cityId === to.id : albumRowFor(city, list.index)?.[0] === list.list;
    const hadChosen = hasChosen(), opened = to && !there && setCityId(to);
    if (city && opened && opened !== cityId) {
      const { name, detail, center, radiusKm } = city;
      // One link after another: still the city from before the first.
      keep({ ...(before?.to === cityId ? before : { city: { id: cityId, name, detail, center, radiusKm, nearby: true }, chosen: hadChosen }), to: opened });
    }
    release();
  }, [on, list]);
  return before?.to === cityId && before.city.id !== cityId ? before : null;
}
