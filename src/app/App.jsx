import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { stampEffect, visitNews } from "../album/album.js";
import { readRanks, watchRanks, writeRanks } from "../album/albumData.js";
import { mergeRanks } from "../album/ranks.js";
import useAlbum from "../album/useAlbum";
import Editor from "../Editor";
import { memoryOptions } from "../memoryFilters";
import useCityData from "../city/useCityData";
import MapPage from "../pages/MapPage";
import PilePage from "../pages/PilePage";
import ListPage from "../pages/ListPage";
import YouPage from "../pages/YouPage";
import PlacePage from "../place/PlacePage";
import Went from "../went/Went";
import BeenPass from "../been/BeenPass";
import SortRanking from "../rank/SortRanking";
import JournalPage from "../pages/JournalPage";
import SettingsPage from "../pages/SettingsPage";
import { forgetName } from "../friends/SendSheet";
import WithPage from "../friends/WithPage";
import { linkHere, useFriendList, useListCity } from "../friends/useFriendList.js";
import { Button, ConfirmProvider, Icon, ToastProvider, useConfirm, useToast } from "../ui";
import { start } from "../ui/slide.js";
import { leaveSteps } from "../ui/useBackStep.js";
import useWide from "../ui/useWide.js";
import { AppContext } from "./AppContext";
import ImportDialog from "./ImportDialog";
import Panel, { forgetScroll } from "./Panel";
import { guestStore } from "./guestStore";
import { hashTarget, pageFromHash, targetHash } from "./routes";
import { sortMemories, sortPlans } from "./outings";
import useJournal from "./useJournal";
import useOutingActions from "./useOutingActions";
import useBackup from "./useBackup";
import "./shell.css";

// The map is always there; these open over it.
const PAGES = { list: ListPage, you: YouPage, pile: PilePage, journal: JournalPage, settings: SettingsPage, with: WithPage };
const NAMES = { map: "Map", list: "List", you: "You", pile: "Saved", journal: "Journal", settings: "Settings" };

// A page that breaks says so and offers a way on, instead of a blank screen.
class Boundary extends Component {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="broken" role="alert">
        <h1 className="page-title" tabIndex={-1}>This page stopped working</h1>
        <p>Your visits and saved places are not touched.</p>
        <Button onClick={() => location.reload()}>Load it again</Button>
      </div>
    );
  }
}

export default function App(props) {
  return <ToastProvider><ConfirmProvider><Shell {...props} /></ConfirmProvider></ToastProvider>;
}

function Shell({ store = guestStore, account = null, accountError = "" }) {
  const toast = useToast(), confirm = useConfirm();
  const journal = useJournal(store, account);
  const { library, ready, canEdit, drafts, storageError, setStorageError, load } = journal;
  const outings = library.outings;
  const friend = useFriendList(), city = useCityData(friend.waiting);
  const album = useAlbum(city, outings);
  const [ranks, setRanks] = useState(readRanks);
  const rerank = useCallback((change) => setRanks((now) => { const next = change(now); writeRanks(next); return next; }), []);
  useEffect(() => watchRanks(() => setRanks(readRanks())), []);
  const [page, setPage] = useState(pageFromHash);
  const [editor, setEditor] = useState(null);
  // Ticking off where you have been ({from}: where the list starts, or none),
  // and putting the places it leaves waiting in order.
  const [ticking, setTicking] = useState(null), [sorting, setSorting] = useState(false), [justTicked, setJustTicked] = useState(false);
  // News is about what came before the form, and before the page: it goes when
  // you do. leaving: the app is on its way to a page and has said so already.
  const leaving = useRef(false), leave = () => { leaving.current = true; toast(null); };
  useEffect(() => { if (editor || ticking || sorting) toast(null); }, [editor, ticking, sorting]);
  useEffect(() => {
    const sync = () => {
      if (!leaving.current) toast(null);
      leaving.current = false;
      const next = pageFromHash();
      if (next === "place") { under.current = history.state?.over || under.current; opened.current = history.state?.place || opened.current; setPlaceId(hashTarget()); }
      setPage(next);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const known = useRef(album.placeById);
  known.current = album.placeById;
  // Whatever is open over the page closes first. Going to the page you are on,
  // or in place of this one (instead), adds nothing for Back to step through.
  const navigate = useCallback((next, instead = false) => leaveSteps(() => {
    const to = pageFromHash(`#${next}`), spot = to === "map" && known.current.get(hashTarget(`#${next}`));
    // To a place on the map: its pin at once, so an open page of it is only lowered.
    if (spot) setPinned(spot);
    leave(); setJustTicked(false);
    forgetScroll(to);
    if (instead || pageFromHash() === to) { history.replaceState(null, "", `#${next}`); window.dispatchEvent(new Event("hashchange")); }
    else location.hash = next;
    setPage(to);
  }), []);
  const [choosing, setChoosing] = useState(false);
  // A place's page opens over the page you were on, which stays as it was. Its
  // step in the history says which that is (over); a link straight to it has none.
  const [placeId, setPlaceId] = useState(() => (pageFromHash() === "place" ? hashTarget() : "")), opened = useRef(history.state?.place || null);
  const under = useRef(page === "place" ? history.state?.over || "map" : page);
  if (page !== "place") under.current = page;
  const cityBefore = useListCity(friend, city, under.current === "with");
  const openPlace = useCallback((place) => leaveSteps(() => { opened.current = place; toast(null);
    // One place after another takes the first one's step in the history. From a
    // friend's list it keeps both, as neither is anywhere else after a reload.
    history[pageFromHash() === "place" ? "replaceState" : "pushState"]({ over: under.current, ...(under.current === "with" && { list: linkHere(), place }) }, "", `#${targetHash("place", place.id)}`); setPlaceId(place.id); setPage("place"); }), []);
  const closePlace = useCallback(() => leaveSteps(() => { if (history.state?.over) { leave(); history.back(); } else navigate(under.current, true); }), [navigate]);
  // To the map; a place pulled up from it is only lowered.
  const toMap = () => { if (page === "place" && under.current === "map") closePlace(); else navigate("map"); };
  // The pin you pressed on the map. Its place stands low over the map until
  // pulled up into the page above; that page closed, it stands there again.
  const [pinned, setPinned] = useState(null), [peekHeight, setPeekHeight] = useState(0), wide = useWide();
  // Another city: the last one's place goes with it.
  const cityWas = useRef(city.cityId);
  useEffect(() => { if (cityWas.current === city.cityId) return; cityWas.current = city.cityId; setTicking(null); setJustTicked(false); if (page === "place") closePlace(); }, [city.cityId]);
  // One you saved or went to elsewhere is not among the open city's places.
  const openPlaceRecord = placeId ? album.placeById.get(placeId) || (opened.current?.id === placeId ? opened.current : null) || outings.find((o) => o.place?.id === placeId)?.place || null : null;
  // Kept in step with the city's places; let go of once it is not one of them
  // (swapped out). Another place's page takes the pin along.
  useEffect(() => { if (album.placeById.size) setPinned((now) => (now && album.placeById.get(now.id)) || null); }, [album.placeById]);
  useEffect(() => { if (openPlaceRecord) setPinned((now) => now && (album.placeById.get(openPlaceRecord.id) || null)); }, [openPlaceRecord?.id]);
  // After a new visit: back on the page it was begun from, as you left it; from
  // the map, there, on the place, now green. And how far that part of town is,
  // with the last one left in it to look at.
  const visited = (outing) => {
    const now = journal.libraryRef.current.outings, id = stampEffect(album.stamps, now, outing)?.stamp.id || outing.place.id, onMap = album.placeById.has(id);
    const { text, see } = visitNews(album.stamps, now, outing, album.parts, album.name);
    // Said once it is on its way: what a page leaves behind goes with it.
    leaveSteps(() => {
      if (under.current === "map") navigate(onMap ? targetHash("map", id) : "map");
      else if (pageFromHash() === "place") closePlace();
      leaveSteps(() => toast(text, see && { action: { label: "See\u00a0it", run: () => openPlace(see) } }));
    });
  };
  const actions = useOutingActions({ journal, account, setEditor, toast, confirm, visited });
  const backup = useBackup({ store, account, journal, setMessage: toast, order: { ranks, swaps: album.swaps },
    addOrder: (kept, ids) => { rerank((now) => mergeRanks(now, kept.ranks, ids)); album.addSwaps(kept.swaps); } });
  const saves = useMemo(() => outings.filter((o) => o.status === "saved").sort((a, b) => (b.source?.savedAt || b.createdAt).localeCompare(a.source?.savedAt || a.createdAt)), [outings]);
  const plans = useMemo(() => sortPlans(outings), [outings]);
  const done = useMemo(() => sortMemories(outings), [outings]);
  const value = {
    page, navigate, toMap, openPlace, openPlaceRecord: page === "place" ? openPlaceRecord : null, choosing, setChoosing, pinned, setPinned, peekHeight,
    cities: city.cities, cityId: city.cityId, setCityId: city.setCityId, city: city.city,
    cityStatus: city.status, cityError: city.error, retryCity: city.retry,
    searchArea:city.searchArea,areaStatus:city.areaStatus,areaMessage:city.areaMessage,photoStatus:city.photoStatus,retryPhotos:city.retryPhotos,
    places: album.places, placeById: album.placeById, states: album.states, album, ranks,
    friend: { ...friend, cityBefore },
    // Rank order, swapped places and your name on a list go with "Delete everything".
    forgetAlbums: () => { rerank(() => ({})); album.forgetSwaps(); forgetName(); },
    outings, saves, plans, done, ready, canEdit, drafts,
    actions: { put: actions.put, remove: actions.remove, addPlan: actions.addPlan, saveVisit: actions.saveVisit, visit: actions.visit, edit: actions.edit, manual: actions.manual, openEditor: setEditor,
      // Over everything: ticking off places you have been, putting the unranked in order.
      tickOff: (from = null) => setTicking({ from }), sortRanks: () => { setJustTicked(false); setSorting(true); } },
    justTicked,
    toast, confirm, account, backup, store, journal,
  };
  const Page = PAGES[under.current], overlaid = page === "place", name = under.current === "with" ? friend.title : NAMES[under.current];
  const standing = overlaid ? openPlaceRecord : page === "map" ? pinned : null, peek = !overlaid && !wide;
  const title = overlaid ? openPlaceRecord?.name || "" : page === "map" ? "" : name;
  useEffect(() => { document.title = title ? `${title}, Boredone` : "Boredone"; }, [title]);
  // What you pressed went with the old page: focus goes to the new one, unless
  // something on it (a sheet, a visit, what opened a place) has taken it.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; start(); return; }
    const timer = setTimeout(() => { if (document.activeElement === document.body) [...document.querySelectorAll(".stage, .panel:not([inert])")].at(-1)?.focus({ preventScroll: true }); });
    return () => clearTimeout(timer);
  }, [page]);
  // How far down the error bar reaches, so nothing starts under it (shell.css).
  const shell = useRef(null), watch = useRef(null);
  const bar = useCallback((el) => {
    watch.current?.disconnect();
    if (!el) { shell.current?.style.removeProperty("--alert"); return; }
    watch.current = new ResizeObserver(() => shell.current?.style.setProperty("--alert", `${el.offsetHeight}px`));
    watch.current.observe(el);
  }, []);
  return (
    <AppContext.Provider value={value}>
      <div ref={shell} className="shell">
        <header className="top">
          <button type="button" className="brand" aria-label="Boredone, back to the map" onClick={() => navigate("map")}>boredone</button>
          <button type="button" className="top-btn top-saved" aria-current={page === "pile" ? "page" : undefined} onClick={() => navigate("pile")}><Icon name="bookmark" size={18} />Saved</button>
          <button type="button" className="top-btn top-you" aria-label="You" title="You" aria-current={page === "you" ? "page" : undefined} onClick={() => navigate("you")}><Icon name="person" size={20} /></button>
        </header>
        {(accountError || storageError) && (
          <div ref={bar} className="shell-alert" role="alert">
            <span>{accountError || (page === "settings" ? storageError.replace(/ Open Settings[^.]*\./, "") : storageError)}</span>
            {journal.recovery && page !== 'settings' && <button type="button" onClick={() => navigate('settings')}>Recover</button>}
            {storageError && <button type="button" onClick={() => { setStorageError(""); load(); }}>Reload</button>}
          </div>
        )}
        <main className="stage" tabIndex={-1} aria-label="Map"><Boundary><MapPage /></Boundary></main>
        {Page && <Panel page={under.current} keep={`${under.current}:${city.cityId}`} className={`page-${under.current}`} label={name} inert={overlaid ? "" : undefined} onClose={() => navigate("map")}><Boundary><Page /></Boundary></Panel>}
        {(overlaid || standing) && <Boundary key={overlaid ? placeId : standing.id}><PlacePage place={standing} back={overlaid && Page ? name : ""} peek={peek} wanted={placeId} loading={!ready || album.status === "loading" || city.status === "loading" || !album.settled}
          onBack={overlaid ? closePlace : () => setPinned(null)} onClose={() => { setPinned(null); if (overlaid) { if (Page) navigate("map"); else closePlace(); } }}
          onExpand={() => openPlace(standing)} onPeekHeight={setPeekHeight} onPlace={overlaid ? openPlace : setPinned} /></Boundary>}
      </div>
      {editor && (() => {
        const Screen = editor.outing.status === "visited" ? Went : Editor;
        return <Boundary key={editor.outing.id}><Screen draftStore={store} validate={store.validateOuting} preserveDate={!!account?.owner} syncEnabled={!!account?.owner}
          {...editor} onClose={() => setEditor(null)} onSave={actions.saveOuting} onDelete={editor.isNew ? null : actions.remove} draftsEnabled onDraftsChanged={journal.refreshDrafts}
          people={memoryOptions(outings).people} ranks={ranks} onRanks={rerank} /></Boundary>;
      })()}
      {ticking && <Boundary><BeenPass from={ticking.from} onClose={() => setTicking(null)} onSave={async (rows) => { await actions.been(rows, album); setJustTicked(rows.filter((row) => row.rating).length > 1); setTicking(null); }} /></Boundary>}
      {sorting && <Boundary><SortRanking onRanks={rerank} onClose={() => setSorting(false)} /></Boundary>}
      {backup.importing && <ImportDialog account={account} importing={backup.importing} importBusy={backup.importBusy} storageError={storageError} onClose={() => !backup.importBusy && backup.setImporting(null)} onExport={backup.exportJournal} onExportOriginal={backup.exportOriginal} onRestore={backup.restore} />}
    </AppContext.Provider>
  );
}
