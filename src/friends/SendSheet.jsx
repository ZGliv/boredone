// "Send to a friend": your ranking of one city, each place that will go on a
// row of its own to take out, and the link that carries them (link.js).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { loadAlbum } from "../album/albumData.js";
import PlaceLine from "../album/PlaceLine";
import { useApp } from "../app/AppContext";
import { placeForOuting } from "../city/cityPlaces.js";
import { kindLabel } from "../city/placeText.js";
import { validCity } from "../city/worldCities.js";
import { verdictLabel } from "../done/boardView";
import { lookOf } from "../place/looks.js";
import { Button, Icon, IconButton, Row, Sheet } from "../ui";
import { isTyped, LEAST, renumber, toSend } from "./cityRanks.js";
import { cleanName, linkTo, MAX_BY, MOST, pack, whose } from "./link.js";
import useCityRanks from "./useCityRanks.js";
import "./friends.css";

const NAME = "boredone.name.v1";
const readName = () => { try { return cleanName(localStorage.getItem(NAME)); } catch { return ""; } };
const writeName = (name) => { try { if (name) localStorage.setItem(NAME, name); else localStorage.removeItem(NAME); } catch { /* Asked for again next time. */ } };
export const forgetName = () => writeName("");

// The cities there is enough of to send. One without a list goes by where it is.
export const sendable = (towns) => towns.filter((town) => town.ranked >= LEAST && (!town.key.startsWith("near:") || validCity(town.city)));
const count = (n) => `${n} ${n === 1 ? "place" : "places"}`;

//   town: the key of the city to send; asked first when there is none
export default function SendSheet({ town: chosen = "", onClose }) {
  const { groups, towns, keyOf } = useCityRanks(), ready = sendable(towns);
  const [key, setKey] = useState(chosen || (ready.length === 1 ? ready[0].key : "")), town = ready.find((t) => t.key === key);
  return (
    <Sheet title={town ? `Send your ${town.name}` : "Which city?"} className="send" onClose={onClose}>
      {(close) => (town ? <Sending town={town} groups={groups} keyOf={keyOf} onSent={close} />
        : <ul className="rows">{ready.map((t) => <li key={t.key}><Row title={t.name} detail={`${count(t.ranked)} ranked`} trail={<Icon name="forward" size={18} />} onClick={() => setKey(t.key)} /></li>)}</ul>)}
    </Sheet>
  );
}

function Sending({ town, groups, keyOf, onSent }) {
  const { places, placeById } = useApp(), list = town.key.startsWith("near:") ? "" : town.key;
  const [by, setBy] = useState(readName), [again, setAgain] = useState(true), [out, setOut] = useState([]), [added, setAdded] = useState([]);
  // What the list calls its places now: one it no longer has goes by its name.
  const [file, setFile] = useState(null);
  useEffect(() => { let live = true; if (list) loadAlbum(list).then((album) => { if (live) setFile(new Map([...album.places, ...album.spares].map((p) => [p.i, p.n]))); }, () => {}); return () => { live = false; }; }, [list]);
  const look = (outing) => placeForOuting(outing, places, placeById) || lookOf(outing);
  function sent({ outing, tier }) {
    const { id, name, category, lat, lng } = outing.place, at = `al:${list}:`, own = list && id.startsWith(at) ? id.slice(at.length) : "";
    return { tier, ...(own && (!file || file.has(own)) && { key: own }), name: file?.get(own) || name, kind: category, ...(!isTyped(outing) && { lat, lng }) };
  }

  // One typed by hand without a city could be in any.
  const here = ({ outing }) => keyOf.get(outing.id) === town.key || (isTyped(outing) && !keyOf.get(outing.id));
  const wanted = (row) => here(row) && (again || row.tier !== 1);
  const going = toSend(groups, (row) => wanted(row) && !out.includes(row.outing.id) && (!isTyped(row.outing) || added.includes(row.outing.id)), MOST);
  // What could go: a rank here is what holds in this city. One typed by hand
  // goes only when added, so while it waits it holds nothing back.
  const all = Object.values(groups).flatMap((rows) => renumber(rows, (row) => here(row) && (row.placed || !isTyped(row.outing)))), typed = all.filter((row) => row.rank && wanted(row) && isTyped(row.outing) && !added.includes(row.outing.id));
  const unplaced = Object.values(groups).flat().filter((row) => !row.placed && here(row)).length, below = all.filter((row) => row.placed && !row.rank).length, regretted = all.some((row) => row.rank && row.tier === 1);
  const rows = going.flatMap((group) => group.rows), left = all.filter((row) => row.rank && wanted(row) && out.includes(row.outing.id)).length;

  // Packed as soon as it changes, so the phone's share sheet opens on the press.
  const inside = JSON.stringify({ by: cleanName(by), rows: rows.map(sent) }), [made, setMade] = useState({});
  const make = () => pack({ list, city: town.city, ...JSON.parse(inside) }).then((packed) => ({ inside, url: linkTo(packed) }), (error) => ({ inside, why: error.why || "old" }));
  useEffect(() => { let live = true; if (rows.length) make().then((next) => { if (live) setMade(next); }); return () => { live = false; }; }, [inside]);
  const [shares, setShares] = useState(() => !!navigator.share), [copied, setCopied] = useState(false), [byHand, setByHand] = useState("");
  useEffect(() => { setCopied(false); setByHand(""); }, [inside]);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 2500); return () => clearTimeout(timer); }, [copied]);
  async function send() {
    const { url, why } = made.inside === inside ? made : await make();
    if (why) { setMade({ inside, why }); return; }
    if (shares) {
      try { await navigator.share({ text: `${by.trim() ? whose(cleanName(by), town.name) : `My ${town.name}`}, ${count(rows.length)}`, url }); onSent(); }
      // Called off, or pressed twice and open already, there is nothing to say.
      // Refused, there is still the link.
      catch (error) { if (!["AbortError", "InvalidStateError"].includes(error.name)) setShares(false); }
      return;
    }
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setByHand(url); }
  }

  // Chosen from the cities, that row is gone; and so is the row of a place taken
  // out, where the next one has the focus. One added is shown where it went.
  const body = useRef(null), next = useRef(-1), joined = useRef("");
  useEffect(() => { body.current.closest(".sheet-body").scrollTop = 0; if (document.activeElement === document.body) body.current.focus({ preventScroll: true }); }, []);
  function take(event, outing) {
    next.current = [...body.current.querySelectorAll(".send-out")].indexOf(event.currentTarget);
    if (isTyped(outing)) setAdded((was) => was.filter((id) => id !== outing.id)); else setOut((was) => [...was, outing.id]);
  }
  function add(outing) { joined.current = outing.id; setAdded((was) => [...was, outing.id]); }
  useEffect(() => {
    const buttons = [...body.current.querySelectorAll(".send-out")], own = joined.current && buttons.find((button) => button.dataset.id === joined.current);
    joined.current = "";
    if (own) { own.focus({ preventScroll: true }); own.scrollIntoView({ block: "center" }); }
    if (next.current < 0) return;
    (buttons[Math.min(next.current, buttons.length - 1)] || body.current).focus({ preventScroll: true });
    next.current = -1;
  }, [out, added]);

  return (
    <div ref={body} className="send-body" tabIndex={-1}>
      <label className="field"><span>Your name, if you like</span>
        <input className="input" value={by} maxLength={MAX_BY} autoComplete="given-name" onChange={(event) => { setBy(event.target.value); writeName(cleanName(event.target.value)); }} /></label>
      <p className="note">Only the places, their order and how you liked them are sent. No dates, notes, photos or who you were with. A sent link cannot be taken back.</p>
      {regretted && <Row className="send-switch" role="switch" aria-checked={again} title="Include places you would not go back to" trail={<span className={`tick${again ? " is-on" : ""}`}>{again && <Icon name="check" size={16} />}</span>} onClick={() => setAgain(!again)} />}
      {going.map((group) => (
        <section key={group.id} aria-label={group.name}>
          <h3 className="eyebrow">{group.name}</h3>
          <ol className="rows">
            {group.rows.map((row) => { const { outing, tier, rank } = row, { name } = sent(row); return (
              <li key={outing.id}><PlaceLine number={rank} place={{ ...look(outing), name }} fact={verdictLabel(tier)} trail={<IconButton icon="close" className="send-out" data-id={outing.id} label={`Leave out ${name}`} onClick={(event) => take(event, outing)} />} /></li>
            ); })}
          </ol>
        </section>
      ))}
      {!rows.length && <p className="empty-line">Nothing left to send.</p>}
      {left > 0 && <Button kind="text" className="send-back" onClick={() => setOut([])}>{left === 1 ? "Put back the one you left out" : `Put back the ${left} you left out`}</Button>}
      {typed.length > 0 && <section aria-label="Places you typed in">
        <h3 className="eyebrow">Places you typed in</h3>
        <p className="note">These stay here unless you add them, and go without their spot on the map.</p>
        <ul className="rows">
          {typed.map(({ outing, tier }) => <li key={outing.id}><PlaceLine place={outing.place} fact={[kindLabel(outing.place.category), verdictLabel(tier)].filter(Boolean).join(" · ")} trail={<Button kind="plain" aria-label={`Add ${outing.place.name}`} onClick={() => add(outing)}>Add</Button>} /></li>)}
        </ul>
      </section>}
      {unplaced > 0 && <p className="note">{count(unplaced)} you have not put in order yet {unplaced === 1 ? "stays" : "stay"} out{below > 0 && `, and so ${below === 1 ? "does the one" : `do the ${below}`} you liked less`}.</p>}
      {rows.length === MOST && <p className="note">One link holds the first {MOST}.</p>}
      <div className="send-foot">
        {made.inside === inside && made.why && <p className="error-line" role="alert">{made.why === "long" ? "That is too much for one link. Leave a few out." : "This browser is too old to make the link."}</p>}
        {byHand && <label className="field"><span>Copy it from here</span><input className="input" readOnly value={byHand} onFocus={(event) => event.target.select()} /></label>}
        <Button className="wide" disabled={!rows.length} onClick={send}>{shares ? "Send" : copied ? "Copied" : "Copy link"}</Button>
        <span className="sr-only" role="status">{copied ? "Copied" : ""}</span>
      </div>
    </div>
  );
}
