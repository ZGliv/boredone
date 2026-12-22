import React, { useCallback, useEffect, useMemo, useState } from "react";
import AfterVisit from "../album/AfterVisit";
import { stampEffect } from "../album/album.js";
import { readRanks, writeRanks } from "../album/albumData.js";
import useAlbum from "../album/useAlbum";
import { startRanking } from "../album/ranks.js";
import Editor from "../Editor";
import { memoryOptions } from "../memoryFilters";
import useCityData from "../city/useCityData";
import MapPage from "../pages/MapPage";
import PilePage from "../pages/PilePage";
import ListPage from "../pages/ListPage";
import PassportPage from "../pages/PassportPage";
import JournalPage from "../pages/JournalPage";
import SettingsPage from "../pages/SettingsPage";
import { ConfirmProvider, ToastProvider, useConfirm, useToast } from "../ui";
import { AppContext } from "./AppContext";
import ImportDialog from "./ImportDialog";
import TabBar from "./TabBar";
import { guestStore } from "./guestStore";
import { pageFromHash } from "./routes";
import { sortMemories, sortPlans } from "./outings";
import useJournal from "./useJournal";
import useOutingActions from "./useOutingActions";
import useBackup from "./useBackup";
import "./shell.css";

const PAGES = { map: MapPage, list: ListPage, passport: PassportPage, pile: PilePage, journal: JournalPage, settings: SettingsPage };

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
  const [ranks, setRanks] = useState(readRanks), [after, setAfter] = useState(null);
  const [page, setPage] = useState(pageFromHash);
  const [editor, setEditor] = useState(null);
  useEffect(() => {
    const sync = () => setPage(pageFromHash());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const navigate = useCallback((next) => {
    if (location.hash !== `#${next}`) location.hash = next;
    setPage(pageFromHash(`#${next}`));
    window.scrollTo(0, 0);
  }, []);
  // A new visit fills its stamp and finds its rank; with nothing to show for
  // it, a line saying it is saved is enough.
  const visited = (outing) => {
    const effect = stampEffect(album.stamps, journal.libraryRef.current.outings, outing);
    if (effect || startRanking(ranks, journal.libraryRef.current.outings, outing)?.against) setAfter({ outing, effect });
    else toast("Saved to journal");
  };
  const actions = useOutingActions({ journal, account, setEditor, toast, confirm, visited });
  const backup = useBackup({ store, account, journal, setMessage: toast });
  const saves = useMemo(() => outings.filter((o) => o.status === "saved").sort((a, b) => (b.source?.savedAt || b.createdAt).localeCompare(a.source?.savedAt || a.createdAt)), [outings]);
  const plans = useMemo(() => sortPlans(outings), [outings]);
  const done = useMemo(() => sortMemories(outings), [outings]);
  const value = {
    page, navigate,
    cities: city.cities, cityId: city.cityId, setCityId: city.setCityId, city: city.city,
    cityStatus: city.status, cityError: city.error, retryCity: city.retry,
    searchArea:city.searchArea,areaStatus:city.areaStatus,areaMessage:city.areaMessage,photoStatus:city.photoStatus,retryPhotos:city.retryPhotos,
    places: album.places, placeById: album.placeById, states: album.states, album, ranks,
    // Rank order and swapped stamps go with "Delete everything".
    forgetAlbums: () => { setRanks({}); writeRanks({}); album.forgetSwaps(); },
    outings, saves, plans, done, ready, canEdit, drafts,
    actions: { put: actions.put, remove: actions.remove, addPlan: actions.addPlan, saveVisit: actions.saveVisit, visit: actions.visit, edit: actions.edit, manual: actions.manual, openEditor: setEditor },
    toast, confirm, account, backup, store, journal,
  };
  const Page = PAGES[page];
  return (
    <AppContext.Provider value={value}>
      <div className={`shell shell-${page}`}>
        {(accountError || storageError) && (
          <div className="shell-alert" role="alert">
            <span>{accountError || storageError}</span>
            {journal.recovery && page !== 'settings' && <button type="button" onClick={() => navigate('settings')}>Recover</button>}
            {storageError && <button type="button" onClick={() => { setStorageError(""); load(); }}>Reload</button>}
          </div>
        )}
        <main className="page" id="main"><Page /></main>
        <TabBar page={page} navigate={navigate} />
      </div>
      {editor && (
        <Editor key={editor.outing.id} draftStore={store} validate={store.validateOuting} preserveDate={!!account?.owner} syncEnabled={!!account?.owner}
          {...editor} onClose={() => setEditor(null)} onSave={actions.saveOuting} draftsEnabled onDraftsChanged={journal.refreshDrafts}
          people={memoryOptions(outings).people} />
      )}
      {after && (
        <AfterVisit key={after.outing.id} visit={after.outing} effect={after.effect} outings={outings} ranks={ranks} onRanks={(next) => { setRanks(next); writeRanks(next); }}
          cityName={album.name} stamps={album.stamps} visits={album.visits} onClose={() => setAfter(null)} />
      )}
      {backup.importing && <ImportDialog account={account} importing={backup.importing} importBusy={backup.importBusy} storageError={storageError} onClose={() => !backup.importBusy && backup.setImporting(null)} onExport={backup.exportJournal} onExportOriginal={backup.exportOriginal} onRestore={backup.restore} />}
    </AppContext.Provider>
  );
}
