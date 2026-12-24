import test from "node:test";
import assert from "node:assert/strict";
import { inPlace, passedPick, planBack, planOff, planToAsk, saveFromPick, outingTypeOptions, eventsQuery, isoWithOffset, linkEvents, pickDay, pickView, planFor, planFromPick, poolKey, saveForPlace, sessionDate, tonightContext, tonightEnd, tonightSaves } from "../src/tonight/tonightModel.js";
import { mergePlaces, nearbyAlbumPlaces } from "../src/album/album.js";
import { decideTonight } from "../src/decide.js";
import { makeSave } from "../src/saves.js";

const bar = { id: "p-bar", name: "Gooski's", lat: 40.4655, lng: -79.9566, category: "bar", neighborhood: "Polish Hill" };
const cafe = { id: "p-cafe", name: "Constellation Coffee", lat: 40.4669, lng: -79.9573, category: "coffee_shop", neighborhood: "Lawrenceville" };
const here = { lat: 40.4650, lng: -79.9560 };

test("isoWithOffset writes local wall-clock time with the zone offset decide needs", () => {
  const now = new Date(2026, 10, 13, 18, 10, 5);
  const iso = isoWithOffset(now);
  assert.match(iso, /^2026-11-13T18:10:05[+-]\d{2}:\d{2}$/);
  assert.equal(Date.parse(iso), now.getTime());
  assert.doesNotThrow(() => decideTonight({ context: tonightContext({ now }) }));
});

test("tonight ends at 5 am and the session day rolls over then, not at midnight", () => {
  const evening = new Date(2026, 10, 13, 21, 0);
  assert.equal(tonightEnd(evening).getTime(), new Date(2026, 10, 14, 5, 0).getTime());
  const late = new Date(2026, 10, 14, 1, 30);
  assert.equal(tonightEnd(late).getTime(), new Date(2026, 10, 14, 5, 0).getTime());
  assert.equal(sessionDate(late), "2026-11-13");
  assert.equal(sessionDate(evening), "2026-11-13");
});

test("context only carries the dials that are set", () => {
  const now = new Date(2026, 10, 13, 18, 0);
  assert.deepEqual(Object.keys(tonightContext({ now })), ["now"]);
  const full = tonightContext({ now, location: { lat: 1, lng: 2, accuracy: 9 }, companions: "date", energy: "low" });
  assert.deepEqual(full.location, { lat: 1, lng: 2 });
  assert.equal(full.companions, "date");
  assert.equal(full.energy, "low");
});

test("eventsQuery asks for tonight around a point, clamped to the server's radius limits", () => {
  const now = new Date(2026, 10, 13, 18, 0);
  const q = new URLSearchParams(eventsQuery({ center: here, radiusKm: 120, now }));
  assert.equal(q.get("radiusKm"), "50");
  assert.equal(q.get("lat"), "40.465");
  assert.equal(Date.parse(q.get("to")), tonightEnd(now).getTime());
  assert.equal(eventsQuery({ center: null, now }), "");
});

test("linkEvents pairs an event with a city place only when name and position agree", () => {
  const [linked, far, other] = linkEvents([
    { id: "e1", title: "Trivia", start: "2026-11-13T20:00:00-05:00", venueName: "Gooski's", lat: 40.4656, lng: -79.9567 },
    { id: "e2", title: "Trivia", start: "2026-11-13T20:00:00-05:00", venueName: "Gooski's", lat: 40.50, lng: -79.90 },
    { id: "e3", title: "Show", start: "2026-11-13T20:00:00-05:00", venueName: "Elsewhere Hall", lat: 40.4656, lng: -79.9567 },
  ], [bar, cafe]);
  assert.equal(linked.placeId, "p-bar");
  assert.equal(far.placeId, undefined);
  assert.equal(other.placeId, undefined);
});

test("pickView keeps decide's reasons but moves distance out and drops the repeated kind line", () => {
  const now = new Date(2026, 10, 13, 18, 0);
  const { picks } = decideTonight({ places: [bar], context: tonightContext({ now, location: here }) });
  const view = pickView(picks[0], { location: here });
  assert.equal(view.title, "Gooski's");
  assert.equal(view.line, "Bar in Polish Hill");
  assert.ok(view.km > 0 && view.km < 1);
  assert.ok(view.reasons.every((r) => !/ away$/.test(r.text)));
  const noLoc = pickView(decideTonight({ places: [bar], context: tonightContext({ now }) }).picks[0]);
  assert.equal(noLoc.km, null);
  assert.deepEqual(noLoc.reasons, []);
});

test("an unplaced note is never one of tonight's three; a placed save is", () => {
  const now = new Date(2026, 10, 13, 18, 0);
  const note = makeSave({ text: "that ramen place Sam mentioned", now: new Date(2026, 10, 1) });
  const reel = makeSave({ url: "https://www.instagram.com/reel/abc", now: new Date(2026, 10, 1) });
  const placed = makeSave({ text: "Gooski's", place: bar, now: new Date(2026, 10, 1) });
  const far = makeSave({ text: "far", place: { id: "p-far", name: "Far Bar", lat: 41.5, lng: -81.7, category: "bar" }, now: new Date(2026, 10, 1) });
  const kept = tonightSaves([note, reel, placed, far], { places: [bar, cafe], placeById: new Map([[bar.id, bar], [cafe.id, cafe]]), center: here, reach: 25 });
  assert.deepEqual(kept.map((s) => s.id), [placed.id]);
  const { picks } = decideTonight({ saves: kept, places: [cafe], context: tonightContext({ now, location: here }) });
  const views = picks.map((p) => pickView(p, { location: here }));
  assert.ok(views.every((v) => v.place && v.spot && v.km != null), "every pick has a place, a spot and a distance");
  const view = views.find((v) => v.save?.id === placed.id);
  assert.equal(view.title, "Gooski's");
  assert.equal(view.reasons[0].tone, "blue");
  assert.equal(view.beyond, false);
  assert.match(view.reasons[0].text, /^Saved/);
});

test("Go turns a placed save into tonight's plan and keeps its source", () => {
  const now = new Date(2026, 10, 13, 19, 0);
  const save = makeSave({ url: "https://www.instagram.com/reel/abc", place: bar, now: new Date(2026, 10, 1) });
  const pick = { id: `save:${save.id}`, kind: "save", save, place: save.place };
  const plan = planFromPick(pick, { outings: [save], now });
  assert.equal(plan.id, save.id);
  assert.equal(plan.status, "planned");
  assert.equal(plan.planDate, "2026-11-13");
  assert.equal(plan.source.app, "instagram");
  assert.equal(planFor(pick, [plan]).id, save.id);
});

test("Go has nothing to plan for a save without a place", () => {
  const save = makeSave({ text: "rooftop bar" });
  assert.equal(planFromPick({ id: "save:x", kind: "save", save }, { now: new Date() }), null);
});

test("Go on a place makes a new plan, or re-dates the one you already had", () => {
  const now = new Date(2026, 10, 13, 19, 0);
  const pick = { id: "place:p-cafe", kind: "place", place: cafe };
  const plan = planFromPick(pick, { outings: [], now });
  assert.equal(plan.place.id, "p-cafe");
  assert.equal(plan.planDate, "2026-11-13");
  const old = { ...plan, planDate: "2026-10-01" };
  const again = planFromPick(pick, { outings: [old], now });
  assert.equal(again.id, plan.id);
  assert.equal(again.planDate, "2026-11-13");
  assert.equal(planFromPick(pick, { outings: [again], now }), again);
});

test("Go on an event plans its venue with the event as the note", () => {
  const now = new Date(2026, 10, 13, 19, 0);
  const event = { id: "tm-1", title: "Late show", start: "2026-11-13T21:00:00-05:00", venueName: "Club Café", lat: 40.43, lng: -79.98, url: "https://example.com/e" };
  const plan = planFromPick({ id: "event:tm-1", kind: "event", event }, { now });
  assert.equal(plan.place.name, "Club Café");
  assert.equal(plan.place.id, "event-tm-1");
  assert.equal(plan.notes, "Late show");
  const unlocated = planFromPick({ id: "event:tm-2", kind: "event", event: { ...event, id: "tm-2", lat: null, lng: null } }, { now });
  assert.equal(unlocated.place.name, "Club Café");
  assert.equal(unlocated.place.lat, undefined);
  const linked = planFromPick({ id: "event:tm-1", kind: "event", event, place: bar }, { now });
  assert.equal(linked.place.id, "p-bar");
});

test("saveForPlace finds the pile entry behind a place, by id or same venue", () => {
  const save = makeSave({ url: "https://www.tiktok.com/@x/video/1", place: { ...bar, id: "guide-77" } });
  const byId = new Map([[bar.id, bar], [cafe.id, cafe]]);
  assert.equal(saveForPlace(bar, [save], [bar, cafe], byId)?.id, save.id);
  assert.equal(saveForPlace(cafe, [save], [bar, cafe], byId), null);
});

test("a plan saved from an older guide is found by venue, so Go and Done never duplicate it", () => {
  const now = new Date(2026, 10, 13, 19, 0);
  const places = [bar, cafe], placeById = new Map(places.map((p) => [p.id, p]));
  const legacy = { id: "legacy-plan", status: "planned", planDate: "2026-11-13", place: { ...bar, id: "osm-node-111" }, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", notes: "", with: "", photos: [], rating: 0, visitDate: "" };
  const pick = { id: "place:p-bar", kind: "place", place: bar };
  assert.equal(planFor(pick, [legacy], { places, placeById })?.id, "legacy-plan");
  assert.equal(planFor({ place: bar }, [legacy], { places, placeById })?.id, "legacy-plan", "the map sheet finds it too");
  assert.equal(planFromPick(pick, { outings: [legacy], now, places, placeById }), legacy, "already tonight: nothing new to write");
  const moved = planFromPick(pick, { outings: [{ ...legacy, planDate: "2026-11-20" }], now, places, placeById });
  assert.equal(moved.id, "legacy-plan");
  assert.equal(moved.planDate, "2026-11-13");
  // A save for a venue that already has a plan re-dates that plan.
  const save = makeSave({ text: "Gooski's", place: bar, now: new Date(2026, 10, 1) });
  const fromSave = planFromPick({ id: `save:${save.id}`, kind: "save", save, place: bar }, { outings: [save, { ...legacy, planDate: "2026-10-01" }], now, places, placeById });
  assert.equal(fromSave.id, "legacy-plan");
});

test("Go re-reads the save: a save done or deleted since the picks were drawn is not overwritten", () => {
  const now = new Date(2026, 10, 13, 19, 0);
  const save = makeSave({ text: "Gooski's", place: bar, now: new Date(2026, 10, 1) });
  const pick = { id: `save:${save.id}`, kind: "save", save, place: bar };
  assert.equal(planFromPick(pick, { outings: [], now }), null, "deleted elsewhere");
  assert.equal(planFromPick(pick, { outings: [{ ...save, status: "visited", visitDate: "2026-11-12", rating: 5 }], now }), null, "done elsewhere");
});

test("a save dated later this week is planned for its own day, not tonight", () => {
  const now = new Date(2026, 10, 12, 19, 0);
  const save = makeSave({ text: "night market", place: cafe, eventDate: "2026-11-14", now: new Date(2026, 10, 10) });
  const pick = { id: `save:${save.id}`, kind: "save", save, place: cafe };
  assert.equal(pickDay(pick, now), "2026-11-14");
  assert.equal(planFromPick(pick, { outings: [save], now }).planDate, "2026-11-14");
  assert.equal(pickDay({ id: "place:p-cafe", kind: "place", place: cafe }, now), "2026-11-12");
  assert.equal(pickDay(pick, new Date(2026, 10, 15, 1, 0)), "2026-11-14", "after midnight it is still that night");
});

test("pickView names a placed save by the city's record", () => {
  const now = new Date(2026, 10, 13, 18, 0);
  const legacy = makeSave({ text: "x", place: { ...bar, id: "guide-1", neighborhood: "" }, now: new Date(2026, 10, 1) });
  const pick = decideTonight({ saves: [legacy], context: tonightContext({ now }) }).picks[0];
  assert.equal(pickView(pick, { placeOf: () => bar }).line, "Bar in Polish Hill");
});


test('Save a real discovery to Pile keeps exact place/source coordinates and no plan date; repeat save is suppressed', () => {
  const places = [cafe], placeById = new Map([[cafe.id, cafe]]), pick = { id: `place:${cafe.id}`, kind: 'place', place: cafe };
  const saved = saveFromPick(pick, { places, placeById });
  assert.equal(saved.status, 'saved'); assert.equal(saved.planDate, ''); assert.equal(saved.visitDate, '');
  assert.equal(saved.place.id, cafe.id); assert.equal(saved.place.lat, cafe.lat); assert.equal(saved.place.lng, cafe.lng);
  assert.equal(saveFromPick(pick, { outings: [saved], places, placeById }), null);
  const plan = planFromPick(pick, { outings: [saved], places, placeById, now: new Date(2026, 10, 13, 18) });
  assert.equal(plan.id, saved.id); assert.equal(plan.status, 'planned'); assert.equal(plan.planDate, '2026-11-13');
  assert.deepEqual(plan.source, saved.source);
  const future = { ...saved, source: { ...saved.source, eventDate: '2026-11-15' } };
  assert.equal(planFromPick(pick, { outings: [future], places, placeById, now: new Date(2026, 10, 13, 18) }).planDate, '2026-11-15');
});

test('Save never turns events or unresolved source wrappers into a place, and existing plans/visits stay unchanged', () => {
  const places = [cafe], placeById = new Map([[cafe.id, cafe]]), pick = { kind: 'place', place: cafe };
  assert.equal(saveFromPick({ kind: 'event', place: cafe, event: { id: 'show' } }), null);
  assert.equal(saveFromPick({ kind: 'save', save: makeSave({ text: 'a note' }) }), null);
  assert.equal(saveFromPick({ kind: 'place' }), null);
  for (const status of ['planned', 'visited']) {
    const existing = { ...makeSave({ place: cafe }), status }, before = structuredClone(existing);
    assert.equal(saveFromPick(pick, { outings: [existing], places, placeById }), null); assert.deepEqual(existing, before);
  }
});

test('outing choices expose only eligible families with actual counts, keeping Events separate', () => {
  assert.deepEqual(outingTypeOptions({ totalPool: 6, familyCounts: { food: 3, outdoors: 2, event: 1, culture: 0 } }), [
    { value: 'all', label: 'Anything', count: 6 }, { value: 'food', label: 'Food', count: 3 },
    { value: 'outdoors', label: 'Outdoors', count: 2 }, { value: 'event', label: 'Events', count: 1 },
  ]);
});

test("the card's corner says it is planned or saved today, so no reason repeats it", () => {
  const now = new Date(2026, 10, 13, 18, 0), plan = { ...makeSave({ place: cafe, now }), id: "p1", status: "planned", planDate: "2026-11-13", source: undefined };
  const { picks } = decideTonight({ saves: [makeSave({ place: bar, now })], places: [bar, cafe], outings: [plan], context: tonightContext({ now }) });
  assert.equal(picks.length, 2);
  for (const pick of picks) assert.deepEqual(pickView(pick).reasons.map((r) => r.text), []);
});

test("Not tonight takes a plan off: back to Saved if it began there, else gone; Undo brings it back", () => {
  const now = new Date(2026, 10, 13, 19, 0), save = makeSave({ text: "Sam said so", place: bar, now: new Date(2026, 10, 1) });
  const fromSave = planFromPick({ id: `save:${save.id}`, kind: "save", save, place: bar }, { outings: [save], now });
  const fresh = planFromPick({ id: "place:p-cafe", kind: "place", place: cafe }, { outings: [], now }), all = [fromSave, fresh];
  const off = planOff(all, fromSave, now);
  assert.equal(off.length, 2);
  assert.equal(off[0].id, save.id); assert.equal(off[0].status, "saved"); assert.equal(off[0].planDate, ""); assert.deepEqual(off[0].source, save.source);
  assert.deepEqual(planOff(all, fresh, now), [fromSave]);
  assert.deepEqual(planOff([{ ...fresh, status: "visited" }], fresh, now).map((o) => o.status), ["visited"], "a visit made of it since is left alone");
  assert.equal(planBack(fromSave, now).id, save.id);
  const again = planBack(fresh, now);
  assert.notEqual(again.id, fresh.id, "a deleted record cannot come back to the account under its id");
  assert.equal(again.planDate, "2026-11-13"); assert.equal(again.place.id, cafe.id);
});

test("a pick passed by is known by its place, an event only by itself", () => {
  assert.deepEqual(passedPick({ id: "save:1", place: bar }), { id: "save:1", place: { id: bar.id, name: bar.name, lat: bar.lat, lng: bar.lng } });
  assert.deepEqual(passedPick({ id: "event:1", place: bar, event: { id: "1" } }), { id: "event:1", place: null });
});

test("the one that goes leaves its spot to the next", () => {
  const list = (ids) => [...ids].map((id) => ({ id })), order = (rows) => rows.map((row) => row.id).join("");
  assert.equal(order(inPlace(list("cbd"), ["a", "b", "c"])), "dbc");
  assert.equal(order(inPlace(list("bc"), ["a", "b", "c"])), "bc");
  assert.equal(order(inPlace(list("xyz"), ["a", "b", "c"])), "xyz");
  assert.equal(order(inPlace(list("ab"), [])), "ab");
});

test("the map asks once about yesterday's plan here, and no other", () => {
  const places = [bar, cafe], placeById = new Map(places.map((p) => [p.id, p]));
  const plan = (id, place, planDate, status = "planned") => ({ id, place, planDate, status });
  const outings = [plan("tonight", cafe, "2026-11-14"), plan("old", cafe, "2026-11-10"), plan("away", { ...bar, id: "x", name: "Elsewhere", lat: 10 }, "2026-11-13"), plan("last", bar, "2026-11-13")];
  const ask = (now, asked) => planToAsk(outings, { now, asked, places, placeById });
  assert.equal(ask(new Date(2026, 10, 14, 10, 0)).plan.id, "last");
  assert.equal(ask(new Date(2026, 10, 14, 10, 0)).place.id, bar.id);
  assert.equal(ask(new Date(2026, 10, 14, 1, 0)), null, "that night is not over");
  assert.equal(ask(new Date(2026, 10, 14, 10, 0), ["last"]), null);
  assert.equal(ask(new Date(2026, 10, 16, 10, 0)), null);
});

test("Not tonight is kept until 5 am, over a reload, and goes with Delete everything", async () => {
  const kept = new Map();
  let full = false;
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { if (full) throw new Error("full"); kept.set(key, value); }, removeItem: (key) => kept.delete(key) };
  try {
    const { readNight, writeNight, forgetNight } = await import("../src/tonight/night.js");
    const none = { night: "2026-11-13", refused: [], asked: [] }, some = { ...none, refused: [{ id: "place:p-bar", place: null }] };
    assert.deepEqual(readNight("2026-11-13"), none);
    writeNight(some);
    assert.deepEqual(readNight("2026-11-13"), some);
    assert.deepEqual(readNight("2026-11-14").refused, []);
    full = true; writeNight({ ...some, asked: ["x"] });
    assert.deepEqual(readNight("2026-11-13").asked, ["x"], "storage full: it holds until the app closes");
    forgetNight();
    assert.deepEqual(readNight("2026-11-13"), none);
    kept.set("boredone.tonight.v1", '{"night":"2026-11-13","refused":[null,{"id":4}],"asked":"no"}');
    assert.deepEqual(readNight("2026-11-13"), none);
  } finally { delete globalThis.localStorage; }
});

test("two events at one venue are two plans, and refusing one leaves the other and a plain plan alone", () => {
  const now = new Date(2026, 10, 13, 18, 0), places = [bar], placeById = new Map([[bar.id, bar]]), known = { places, placeById };
  const show = (id, title) => ({ id: `event:${id}`, kind: "event", place: bar, event: { id, title, start: "2026-11-13T21:00:00-05:00", venueName: bar.name, lat: bar.lat, lng: bar.lng } });
  const early = show("e1", "Early show"), late = show("e2", "Late show");
  const plan = planFromPick(early, { outings: [], now, ...known });
  assert.equal(planFor(early, [plan], known).id, plan.id);
  assert.equal(planFor(early, [{ ...plan, notes: "Early show\nwith Sam" }], known).id, plan.id, "a line of your own under it changes nothing");
  assert.equal(planFor(late, [plan], known), null);
  assert.equal(planFor({ place: bar }, [plan], known).id, plan.id, "the venue itself has a plan");
  const second = planFromPick(late, { outings: [plan], now, ...known });
  assert.notEqual(second.id, plan.id);
  assert.equal(second.notes, "Late show");
  // Planned before you knew of the show: not its plan, until you go to it.
  const plain = { ...plan, id: "plain", notes: "", planDate: "2026-11-20" };
  assert.equal(planFor(late, [plain], known), null);
  const taken = planFromPick(late, { outings: [plain], now, ...known });
  assert.deepEqual([taken.id, taken.planDate, taken.notes], ["plain", "2026-11-13", "Late show"]);
});

test("a visit since then answers for yesterday's plan", () => {
  const places = [bar], placeById = new Map([[bar.id, bar]]), now = new Date(2026, 10, 14, 10, 0);
  const plan = { id: "last", place: bar, planDate: "2026-11-13", status: "planned" }, visit = (visitDate) => ({ id: "v", place: bar, visitDate, status: "visited" });
  assert.equal(planToAsk([plan, visit("2026-11-13")], { now, places, placeById }), null);
  assert.equal(planToAsk([plan, visit("2026-10-01")], { now, places, placeById }).plan.id, "last");
});

test("saving or planning in a city without a written list leaves tonight's pool as it was", () => {
  const guide = [bar, cafe, { ...bar, id: "p-park", name: "West End Overlook", category: "park", lat: 40.44 }].map((p) => ({ ...p, website: "https://example.com" }));
  // As useAlbum.js makes them again whenever the journal changes.
  const made = () => { const stamps = nearbyAlbumPlaces(guide, here, new Set()); return [mergePlaces(stamps, guide), new Set(stamps.map((s) => s.id))]; };
  assert.notEqual(made()[0], made()[0]);
  assert.equal(poolKey(...made()), poolKey(...made()));
  assert.notEqual(poolKey(...made()), poolKey(made()[0].slice(1), null));
});
