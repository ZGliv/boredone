import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { stampEffect } from "../album/album.js";
import { readRanks, writeRanks } from "../album/albumData.js";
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
import JournalPage from "../pages/JournalPage";
import SettingsPage from "../pages/SettingsPage";
import { ConfirmProvider, ToastProvider, Word, useConfirm, useToast } from "../ui";
import { AppContext } from "./AppContext";
import ImportDialog from "./ImportDialog";
import { guestStore } from "./guestStore";
import { hashTarget, pageFromHash, targetHash } from "./routes";
import { sortMemories, sortPlans } from "./outings";
import useJournal from "./useJournal";
import useOutingActions from "./useOutingActions";
import useBackup from "./useBackup";
import "./shell.css";

const PAGES = { map: MapPage, list: ListPage, you: YouPage, pile: PilePage, journal: JournalPage, settings: SettingsPage };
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
        <Word side="left" onClick={() => location.reload()}>Load it again</Word>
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
  const city = useCityData();
  const album = useAlbum(city, outings);
  const [ranks, setRanks] = useState(readRanks);
  const [page, setPage] = useState(pageFromHash);
  const [editor, setEditor] = useState(null);
  useEffect(() => {
    const sync = () => { const next = pageFromHash(); setPage(next); if (next === "place") setPlaceId(hashTarget()); };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const navigate = useCallback((next) => {
    // A form's own step in the history (useOutingForm) is used up by leaving it.
    if (history.state?.form) { history.replaceState(null, "", `#${next}`); window.dispatchEvent(new Event("hashchange")); }
    else if (location.hash !== `#${next}`) location.hash = next;
    setPage(pageFromHash(`#${next}`));
    window.scrollTo(0, 0);
  }, []);
  // A place's page opens over the page you were on, which stays as it was.
  const [placeId, setPlaceId] = useState(() => (pageFromHash() === "place" ? hashTarget() : "")), opened = useRef(null), depth = useRef(0);
  const under = useRef(page === "place" ? "map" : page);
  if (page !== "place") under.current = page;
  useEffect(() => { if (page !== "place") depth.current = 0; }, [page]);
  const openPlace = useCallback((place) => { opened.current = place; depth.current += 1; location.hash = targetHash("place", place.id); setPlaceId(place.id); setPage("place"); }, []);
  const closePlace = useCallback(() => { if (depth.current) history.back(); else navigate(under.current); }, [navigate]);
  // One you saved or went to elsewhere is not among the open city's places.
  const openPlaceRecord = placeId ? album.placeById.get(placeId) || (opened.current?.id === placeId ? opened.current : null) || outings.find((o) => o.place?.id === placeId)?.place || null : null;
  // After a new visit: the map, on the place, now green, and the new count.
  const visited = (outing) => {
    const effect = stampEffect(album.stamps, journal.libraryRef.current.outings, outing);
    toast(effect ? `${effect.done} of ${effect.total} in ${album.name}` : "In your journal", { adds: true, ms: 6000 });
    const id = effect?.stamp.id || outing.place.id;
    navigate(album.placeById.has(id) ? targetHash("map", id) : "map");
  };
  const actions = useOutingActions({ journal, account, setEditor, toast, confirm, visited });
  const backup = useBackup({ store, account, journal, setMessage: toast });
  const saves = useMemo(() => outings.filter((o) => o.status === "saved").sort((a, b) => (b.source?.savedAt || b.createdAt).localeCompare(a.source?.savedAt || a.createdAt)), [outings]);
  const plans = useMemo(() => sortPlans(outings), [outings]);
  const done = useMemo(() => sortMemories(outings), [outings]);
  const value = {
    page, navigate, openPlace,
    cities: city.cities, cityId: city.cityId, setCityId: city.setCityId, city: city.city,
    cityStatus: city.status, cityError: city.error, retryCity: city.retry,
    searchArea:city.searchArea,areaStatus:city.areaStatus,areaMessage:city.areaMessage,photoStatus:city.photoStatus,retryPhotos:city.retryPhotos,
    places: album.places, placeById: album.placeById, states: album.states, album, ranks,
    // Rank order and swapped places go with "Delete everything".
    forgetAlbums: () => { setRanks({}); writeRanks({}); album.forgetSwaps(); },
    outings, saves, plans, done, ready, canEdit, drafts,
    actions: { put: actions.put, remove: actions.remove, addPlan: actions.addPlan, saveVisit: actions.saveVisit, visit: actions.visit, edit: actions.edit, manual: actions.manual, openEditor: setEditor },
    toast, confirm, account, backup, store, journal,
  };
  const Page = PAGES[under.current], overlaid = page === "place";
  return (
    <AppContext.Provider value={value}>
      <div className={`shell shell-${under.current}`}>
        {(accountError || storageError) && (
          <div className="shell-alert" role="alert">
            <span>{accountError || (page === "settings" ? storageError.replace(/ Open Settings[^.]*\./, "") : storageError)}</span>
            {journal.recovery && page !== 'settings' && <button type="button" onClick={() => navigate('settings')}>Recover</button>}
            {storageError && <button type="button" onClick={() => { setStorageError(""); load(); }}>Reload</button>}
          </div>
        )}
        <main className="page" id="main" inert={overlaid ? "" : undefined}><Boundary key={under.current}><Page /></Boundary></main>
        {overlaid && <Boundary key={placeId}><PlacePage place={openPlaceRecord} back={NAMES[under.current]} loading={!ready || album.status === "loading" || city.status === "loading"} onClose={closePlace} /></Boundary>}
      </div>
      {editor && (() => {
        const Screen = editor.outing.status === "visited" ? Went : Editor;
        return <Boundary key={editor.outing.id}><Screen draftStore={store} validate={store.validateOuting} preserveDate={!!account?.owner} syncEnabled={!!account?.owner}
          {...editor} onClose={() => setEditor(null)} onSave={actions.saveOuting} onDelete={editor.isNew ? null : actions.remove} draftsEnabled onDraftsChanged={journal.refreshDrafts}
          people={memoryOptions(outings).people} ranks={ranks} onRanks={(next) => { setRanks(next); writeRanks(next); }} /></Boundary>;
      })()}
      {backup.importing && <ImportDialog account={account} importing={backup.importing} importBusy={backup.importBusy} storageError={storageError} onClose={() => !backup.importBusy && backup.setImporting(null)} onExport={backup.exportJournal} onExportOriginal={backup.exportOriginal} onRestore={backup.restore} />}
    </AppContext.Provider>
  );
}
