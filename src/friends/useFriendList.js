// A friend's list, opened from its link: read out of the address, and its city
// opened behind it. App holds this, because a link followed into a closed app
// has to be read before the first city loads.
import { useCallback, useEffect, useRef, useState } from "react";
import { albumRowFor } from "../album/album.js";
import { loadAlbumIndex } from "../album/albumData.js";
import { hashTarget, pageFromHash } from "../app/routes.js";
import useHashTarget from "../app/useHashTarget.js";
import { hasChosen } from "../city/useCityData.js";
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

//   status    "reading" | "open" | "damaged" | "newer" | "old" (browser) | "failed"
//   list      what is in it, once open; title: "Zack's Pittsburgh"
//   waiting   no city is to load before this one is known; release() ends that
export function useFriendList() {
  // The link last followed: a place opened from the list has an address of its own.
  const link = useRef("");
  useHashTarget("with");
  if (pageFromHash() === "with") link.current = hashTarget();
  const text = link.current, [read, setRead] = useState({ text: null }), [attempt, setAttempt] = useState(0);
  const [waiting, setWaiting] = useState(() => pageFromHash() === "with"), release = useCallback(() => setWaiting(false), []);
  useEffect(() => {
    let live = true;
    setRead({ text: null });
    open(text).then((list) => { if (live) setRead({ text, status: "open", list }); }, (error) => { if (live) { setRead({ text, status: error.why || "failed" }); release(); } });
    return () => { live = false; };
  }, [text, attempt]);
  const now = read.text === text ? read : { status: "reading" }, list = now.list || null;
  return { status: now.status, list, title: list ? whose(list.by, list.name) : "A friend's list", waiting, release, retry: () => setAttempt((n) => n + 1) };
}

// Opens the list's city, once each time you come to the list, so you can still
// go to another from there. on: the list is the page. Returns the city it took
// the place of, {id, name, chosen: by you}, or null.
export function useListCity({ list, release }, { city, cities, cityId, setCityId }, on) {
  const [from, setFrom] = useState(null);
  useEffect(() => {
    if (!list) return;
    if (!on) { release(); return; }
    const to = list.city || townOf({ place: { id: `al:${list.list}:` } }, { index: list.index, cities })?.city;
    // Two areas can share one list, and then the open one will do.
    const there = list.city ? cityId === to.id : albumRowFor(city, list.index)?.[0] === list.list;
    if (to && !there) { setFrom({ id: cityId, name: city?.name || "", chosen: hasChosen() }); setCityId(to); }
    release();
  }, [on, list]);
  return from?.id === cityId ? null : from;
}
