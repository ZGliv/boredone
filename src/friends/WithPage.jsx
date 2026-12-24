// A friend's list of one city, from the link they sent: what you both have
// been to, then their places in their order, each with your own word on it or a
// way to save it. Nothing here writes to your journal but Save.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { albumPlaces, albumRowFor, atStamps, sparePlaces } from "../album/album.js";
import { loadAlbum } from "../album/albumData.js";
import MapCredit from "../album/MapCredit";
import PlaceLine from "../album/PlaceLine";
import { useApp } from "../app/AppContext";
import { placeStates } from "../city/cityPlaces.js";
import { verdictLabel } from "../done/boardView";
import { makeSave } from "../saves";
import { saveForPlace } from "../tonight/tonightModel";
import { Button, IconButton, PageHead } from "../ui";
import { compareLists, grouped, nameSome, placesOf, saysOf, yourWords } from "./compareLists.js";
import SendSheet, { sendable } from "./SendSheet";
import useCityRanks from "./useCityRanks.js";
import "./friends.css";

const YOURS = { 5: "you: loved it", 3: "you: fine", 1: "you: not again", 0: "you have been" };
const count = (n) => `${n} ${n === 1 ? "place" : "places"}`;

export default function WithPage() {
  const { friend } = useApp(), { status, list, title, retry } = friend;
  const trouble = {
    damaged: ["This link is incomplete. Ask for it again, and copy all of it."],
    newer: ["This list was sent from a newer Boredone. Reload to open it.", "Reload", () => location.reload()],
    old: ["This browser is too old to open the list. Try another one."],
    failed: ["This list didn't load.", "Try again", retry],
  }[status];
  return (
    <>
      <PageHead title={title} />
      {status === "reading" && <p className="empty-line" role="status">Opening the list.</p>}
      {trouble && <div className="empty" role="alert"><p>{trouble[0]}</p>{trouble[1] && <Button kind="plain" onClick={trouble[2]}>{trouble[1]}</Button>}</div>}
      {list && <List list={list} from={friend.cityBefore} />}
    </>
  );
}

function List({ list, from }) {
  const { album, places, placeById, outings, saves, done, ready, canEdit, actions, openPlace, setCityId, navigate, toast } = useApp();
  // The list's own file, so its places have their names whichever city is open.
  const keyed = !!list.list, [file, setFile] = useState({ status: keyed ? "loading" : "in", listed: [] }), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!keyed) { setFile({ status: "in", listed: [] }); return; }
    let live = true;
    setFile({ status: "loading", listed: [] });
    loadAlbum(list.list).then((it) => { if (live) setFile({ status: "in", listed: [...albumPlaces(it), ...sparePlaces(it)] }); }, () => { if (live) setFile({ status: "failed", listed: [] }); });
    return () => { live = false; };
  }, [list, attempt]);

  // One that did not load leaves the places that go by their own names.
  const { rows, gone } = useMemo(() => placesOf(file.status === "in" ? list.rows : list.rows.filter((row) => !row.key), { list: list.list, listed: file.listed, places, placeById }), [list, file, places, placeById]);
  const theirs = useMemo(() => rows.map(({ place }) => place), [rows]);
  const words = useMemo(() => yourWords(theirs, outings), [theirs, outings]), states = useMemo(() => placeStates(theirs, atStamps(theirs, outings)), [theirs, outings]);
  const seen = rows.map((row) => ({ ...row, mine: words.get(row.place.id) })), common = compareLists(seen);

  const saving = useRef(false);
  async function save(place) {
    if (saving.current) return;
    saving.current = true;
    const had = saveForPlace(place, atStamps(theirs, saves), theirs, new Map(theirs.map((p) => [p.id, p])));
    try { await (had ? actions.remove(saves.find((s) => s.id === had.id)) : actions.put(makeSave({ place }))); } catch (error) { toast(error.message); }
    saving.current = false;
  }

  // A town may have got its written list since.
  const { towns } = useCityRanks(), key = list.list || albumRowFor(list.city, album.index)?.[0] || `near:${list.city.id}`, mine = sendable(towns).find((town) => town.key === key), [sending, setSending] = useState(false);
  const facts = ({ place, tier, mine: said }) => [verdictLabel(tier), said != null ? YOURS[said] : states.get(place.id) === "planned" && "planned"].filter(Boolean).join(" · ");

  return (
    <>
      {rows.length > 0 && <p className="with-sum">{count(rows.length)}, best first, as it was when it was sent</p>}
      {file.status === "loading" && <p className="empty-line" role="status">Getting the list for {list.name}.</p>}
      {file.status === "failed" && <div className="empty" role="alert"><p>The names of {rows.length ? "the other" : "these"} places didn't load.</p><Button kind="plain" onClick={() => setAttempt((n) => n + 1)}>Try again</Button></div>}
      {common && <section className="with-both" aria-label="The two of you">
        <p><b>{common.both === rows.length ? `You have both been to all ${rows.length}` : `You have both been to ${common.both} of these ${rows.length}`}</b></p>
        {common.loved.length > 0 && <div><h2>You both loved</h2><p><b>{nameSome(common.loved)}</b></p></div>}
        {common.differ.length > 0 && <div><h2>You see it differently</h2>{common.differ.map((row) => <p key={row.place.id}><b>{row.place.name}</b><span>{saysOf(list.by, row)}</span></p>)}</div>}
      </section>}
      {grouped(seen).map((group) => (
        <section key={group.id} aria-label={group.name}>
          <h2 className="group-title">{group.name}</h2>
          <ol className="rows">
            {group.rows.map((row, i) => { const { place } = row, state = states.get(place.id), saved = state === "saved"; return (
              <li key={place.id} className="with-row">
                <PlaceLine number={i + 1} place={place} fact={facts(row)} onClick={() => openPlace(place)} />
                {ready && row.mine == null && state !== "planned" && <IconButton icon="bookmark" className={saved ? "is-saved" : ""} label={saved ? `Saved: ${place.name}` : `Save ${place.name}`} aria-pressed={saved} disabled={!canEdit} onClick={() => save(place)} />}
              </li>
            ); })}
          </ol>
        </section>
      ))}
      {gone > 0 && <p className="note">{count(gone)} {gone === 1 ? "is" : "are"} no longer on the map.</p>}
      {ready && file.status !== "loading" && <div className="with-end">
        {mine ? <Button className="wide" onClick={() => setSending(true)}>Send yours back</Button>
          : album.id === key && album.stamps.length > 0 && <Button kind="plain" className="wide" disabled={!canEdit} onClick={() => actions.tickOff()}>Tick off where you have been</Button>}
        {from && (from.chosen || done.length > 0) && <Button kind="text" onClick={() => { setCityId(from.city); navigate("map"); }}>Back to {from.city.name}</Button>}
        {!done.length && <HomeScreen />}
      </div>}
      <MapCredit className="note" />
      {sending && <SendSheet town={key} onClose={() => setSending(false)} />}
    </>
  );
}

// On an iPhone the app on the home screen keeps its own journal, and a link
// opens beside it, in the browser. Pasted under Saved it opens in the app.
function HomeScreen() {
  const [shown] = useState(() => matchMedia("(pointer: coarse)").matches && !matchMedia("(display-mode: standalone)").matches && !navigator.standalone), [copied, setCopied] = useState(false);
  if (!shown) return null;
  return <p className="note with-home">Use Boredone from your home screen? Copy this link and paste it under Saved. <button type="button" onClick={() => navigator.clipboard?.writeText(location.href).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy link"}</button></p>;
}
