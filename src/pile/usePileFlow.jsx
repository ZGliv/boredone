// Saved's sheets and the flow behind them, shared by Saved, the Map's "Add a
// place" and a place's own page: paste a link or words -> store the save ->
// ask the resolver -> "Is this the place?" / "What was it?" -> placed, or kept
// as a note; and finding the place for a save without one, or a better one.
// Adding stores the save first, then asks POST /api/resolve-save and matches
// the answer against the city's places; whatever the resolver does, the save
// is already kept. A pasted link to a friend's list opens that instead.
//   position: {lat, lng} of the person, or null (never asks for it)
// Returns { open(sheet), element, dates(save, change), tonight(save),
// goLabel(save) }: open({type: "add"}), open({type: "save", id, finding?});
// render `element` once.
import React, { useRef, useState } from "react";
import { useApp } from "../app/AppContext";
import { linkIn } from "../friends/link.js";
import { validateOuting } from "../model";
import { clipText } from "../saveSource";
import { attachPlace, findDuplicate, makeSave } from "../saves";
import { pickDay, planFromPick } from "../tonight/tonightModel";
import { AddSheet, CaptionSheet } from "./AddSheet";
import ConfirmSheet from "./ConfirmSheet";
import SaveSheet from "./SaveSheet";
import { usesMiles } from "../map/homeText.js";
import { ERROR_TEXT, candidateQueue, captionDates, fromLine, namedQueue, readInput, requestResolve, tonightDate } from "./pile";
// The sheets' own styles live with the Saved page.
import "../pages/PilePage.css";

const stamp = () => new Date().toISOString();
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// "Go tonight", or "Go Saturday" for a save dated later this week.
function goLabel(save, now) {
  const day = pickDay({ save }, now);
  return day === tonightDate(now) ? "Go tonight" : `Go ${DAYS[new Date(`${day}T12:00:00`).getDay()]}`;
}
const DUPLICATE = { saved: "Already saved", planned: "Already planned", visited: "You have been there" };

export default function usePileFlow(position = null) {
  const { outings, places, placeById, album, city, cityStatus, actions, canEdit, toast, navigate } = useApp();
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const flow = useRef(0);
  const outingsRef = useRef(outings);
  outingsRef.current = outings;
  // The session day: until 5 am a save for "tonight" is still tonight.
  const now = new Date(), today = tonightDate(now);
  const miles = usesMiles(city, album.index);
  const searchNear = position ? { ...position, city: city.name } : city.center ? { ...city.center, city: city.name } : null;
  const current = sheet ? outings.find((o) => o.id === sheet.id) : null;

  const close = () => { flow.current += 1; setSheet(null); setBusy(false); };
  const store = async (next) => {
    if (await actions.put(next)) return next;
    throw new Error("Not saved");
  };
  const withSource = (save, change) => validateOuting({ ...save, source: { ...save.source, ...change }, updatedAt: stamp() });

  // Match a stored save by its name, else ask the resolver, and route the
  // answer. again: the name's own matches were turned down. Every failure
  // leaves the save as a note.
  async function lookUp(save, { again = false } = {}) {
    const id = ++flow.current;
    toast(null);
    // Nothing to match against yet; "Look up again" works once places are in.
    if (!places.length) { toast(cityStatus === "error" ? "Places didn't load. Kept as a note" : "Places loading. Kept as a note"); setSheet(null); return; }
    const named = again ? [] : namedQueue(save.source || {}, places, searchNear);
    if (named.length) { setSheet({ type: "confirm", id: save.id, queue: named, index: 0 }); return; }
    setBusy(true);
    const result = await requestResolve(
      { url: save.source?.url || "", text: save.source?.text || "", near: searchNear, today },
      { online: navigator.onLine !== false },
    );
    if (id !== flow.current) return;
    setBusy(false);
    if (result.status === "error") {
      toast(ERROR_TEXT[result.reason], { action: { label: "Retry", run: () => { const live = outingsRef.current.find((o) => o.id === save.id); if (live?.status === "saved" && !live.place) lookUp(live); } } });
      setSheet(null);
      return;
    }
    if (result.status === "needs-text") { setSheet({ type: "caption", id: save.id }); return; }
    const queue = candidateQueue(result.candidates, places, searchNear);
    if (queue.length) { setSheet({ type: "confirm", id: save.id, queue, index: 0 }); return; }
    const dates = captionDates(save, result.candidates[0]);
    if (dates) await store(withSource(save, dates)).catch(() => {});
    toast("No match. Kept as a note");
    setSheet(null);
  }

  // A friend's list opens as one, and is never looked up.
  function isList(value) {
    const link = linkIn(value);
    if (link == null) return false;
    close();
    navigate(`with/${link}`);
    return true;
  }

  async function add(value) {
    if (isList(value)) return;
    const { url, text } = readInput(value);
    const save = makeSave({ url, text });
    const twin = findDuplicate(outings, save);
    if (twin) {
      toast(DUPLICATE[twin.status]);
      setSheet(twin.status === "saved" && !twin.place ? { type: "save", id: twin.id } : null);
      return;
    }
    await store(save);
    await lookUp(save);
  }

  async function confirmYes() {
    const entry = sheet.queue[sheet.index];
    let next = attachPlace(current, entry.place);
    const dates = captionDates(next, entry.candidate);
    if (dates) next = withSource(next, dates);
    try { await store(next); } catch { return; }
    toast("Saved with its place");
    close();
  }

  async function pick(save, place) {
    try { await store(attachPlace(save, place)); } catch { return false; }
    toast("Saved with its place");
    return true;
  }

  async function caption(save, text) {
    if (isList(text)) return;
    const next = withSource(save, { text: clipText(text) });
    try { await store(next); } catch { return; }
    await lookUp(next);
  }

  // A plan already standing for the venue is moved to tonight, never doubled.
  async function tonight(save) {
    let plan;
    try { plan = planFromPick({ id: `save:${save.id}`, kind: "save", save, place: save.place }, { outings, now: new Date(), places, placeById }); } catch (e) { toast(e.message); return; }
    if (!plan) return;
    try { await store(plan); } catch { return; }
    toast(plan.planDate === tonightDate() ? "On tonight's plan" : "Planned");
    close();
  }

  async function dates(save, change) {
    const next = { ...change };
    if (next.eventDate !== undefined && save.source.expiresAt && next.eventDate && save.source.expiresAt < next.eventDate) next.expiresAt = "";
    try { await store(withSource(save, next)); } catch { /* storage error banner says why */ }
  }

  const element = (
    <>
      {sheet?.type === "add" && <AddSheet onSubmit={add} onClose={close} />}
      {sheet?.type === "caption" && current && (
        <CaptionSheet key={`caption-${current.id}`} source={fromLine(current, now)} onSubmit={(text) => caption(current, text)} onClose={close} />
      )}
      {sheet?.type === "confirm" && current && (
        <ConfirmSheet key={`confirm-${current.id}`} from={fromLine(current, now)}
          entry={sheet.queue[sheet.index]} index={sheet.index} total={sheet.queue.length} near={position} miles={miles}
          onYes={confirmYes} onKeep={close} onClose={close}
          onNext={() => setSheet(sheet.index + 1 < sheet.queue.length ? { ...sheet, index: sheet.index + 1 } : { type: "save", id: current.id, finding: true })} />
      )}
      {sheet?.type === "save" && current && (
        <SaveSheet key={`save-${current.id}`} save={current} near={position} miles={miles} now={now} cityName={city.name} places={places}
          canEdit={canEdit && current.status === "saved"} finding={sheet.finding} busy={busy}
          onDates={(change) => dates(current, change)} onPick={(place) => pick(current, place)} onLookUp={() => lookUp(current, { again: true })}
          onRemove={async () => { if (await actions.remove(current)) close(); }} onClose={close} />
      )}
    </>
  );
  return { open: setSheet, element, dates, tonight, goLabel: (save) => goLabel(save, now) };
}
