// SettingsPage — owner: builder C.
//
// Contract: takes no props; reads from useApp() (src/app/AppContext.js):
//   account, journal (library, sync), backup {exportJournal, importFile},
//   ready, canEdit, outings, city, navigate.
// Reached from the Passport header only. License credits for the map and
// place data live here because the map carries no info icon.
import React, { useState } from "react";
import AccountPanel, { syncLabel } from "../AccountPanel";
import { useApp } from "../app/AppContext";
import { count } from "../city/placeText";
import { Button } from "../ui";
import { version } from "../../package.json";
import "./SettingsPage.css";

// "Text (https://x)" -> text with the URL as a link.
function License({ text }) {
  const parts = text.split(/\s*\((https:\/\/[^)\s]+)\)/);
  return <li>{parts.map((part, i) => (i % 2 ? <React.Fragment key={i}> <a href={part} target="_blank" rel="noreferrer">{new URL(part).hostname.replace(/^www\./, "")}</a></React.Fragment> : part))}</li>;
}

export default function SettingsPage() {
  const { account, journal, backup, ready, canEdit, outings, city, navigate, store, drafts, toast, confirm, forgetAlbums } = useApp();
  const [erasing, setErasing] = useState(false);
  const owner = !!account?.owner;
  // What is on this device, in the app's own words: "1 done · 4 saved · 2 planned".
  const parts = [["visited", "done"], ["saved", "saved"], ["planned", "planned"]]
    .map(([status, word]) => [outings.filter((o) => o.status === status).length, word])
    .filter(([n]) => n);
  const tally = parts.map(([n, word]) => `${count(n)} ${word}`).join(" · ");

  async function eraseDevice() {
    setErasing(true);
    try {
      if (store.prepareErase && store.erase) {
        const snapshot = await store.prepareErase();
        const retained = snapshot.entries.filter(([key]) => key.startsWith('recovery:')).length;
        const pending = snapshot.entries.filter(([key]) => key.startsWith('draft:')).length;
        const records = snapshot.entries.find(([key]) => key === 'current')?.[1]?.outings?.length || 0;
        const label = `${records} outing${records === 1 ? '' : 's'}, ${pending} draft${pending === 1 ? '' : 's'} and ${retained} retained original${retained === 1 ? '' : 's'}`;
        if (!(await confirm(`Delete ${label} from this device?`, { action: 'Delete all' }))) return;
        await journal.erase(snapshot);
      } else {
        if (!(await confirm(tally ? `Delete ${tally}?` : 'Delete drafts?', { action: 'Delete all' }))) return;
        await journal.commit([]);
        for (const draft of drafts) await store.deleteDraft(draft.id, draft.savedAt);
        await journal.refreshDrafts();
      }
      forgetAlbums();
      toast("Deleted");
    } catch (e) {
      journal.setStorageError(e.message);
    } finally {
      setErasing(false);
    }
  }

  return (
    <div className="settings">
      <Button variant="text" icon="back" className="settings-back" onClick={() => navigate("passport")}>Passport</Button>
      <h1 className="page-title">Settings</h1>

      <h2 className="t-caps section-label">Journal</h2>
      <dl className="settings-facts">
        <div><dt>{syncLabel(account, journal.library.sync)}</dt><dd className="t-tab">{parts.map(([n, word], i) => (
          <React.Fragment key={word}>{i > 0 && " · "}<span className={word === "done" ? "tally-done" : "tally-pile"}>{count(n)} {word}</span></React.Fragment>
        ))}</dd></div>
      </dl>
      {journal.recovery && <p className="settings-recovery" role="status">This device’s journal could not be read. Download its original data, or choose a Boredone backup to restore.</p>}
      <div className="settings-actions">
        {journal.recovery ? <Button variant="quiet" onClick={backup.exportOriginal}>Download original</Button> : <Button variant="quiet" disabled={!ready || !outings.length} onClick={backup.exportJournal}>Export backup</Button>}
        <label className={`btn ${journal.recovery ? "btn-primary" : "btn-quiet"}${canEdit || journal.recovery ? "" : " is-disabled"}`}>
          {journal.recovery ? "Choose backup" : "Import backup"}
          <input className="sr-only" type="file" accept="application/json,.json" onChange={backup.importFile} disabled={!canEdit && !journal.recovery} />
        </label>
      </div>

      {!journal.recovery && journal.retainedOriginal && <div className="settings-retained">
        <p>Original data from the most recent recovery is retained on this device. This copy is for safekeeping, not a restorable backup.</p>
        <Button variant="text" onClick={backup.exportOriginal}>Download retained original</Button>
      </div>}

      {account && <AccountPanel account={account} library={journal.library} onChanged={journal.load} onExport={backup.exportJournal} />}

      {!owner && (
        <div className="settings-actions">
          <Button variant="quiet" className="settings-erase" disabled={!canEdit || erasing || (!outings.length && !drafts.length && !journal.retainedOriginal)} onClick={eraseDevice}>
            {erasing ? "Deleting" : "Delete everything"}
          </Button>
        </div>
      )}

      <h2 className="t-caps section-label">Sources</h2>
      <ul className="settings-list settings-sources">
        {(city.licences || []).map((text) => <License key={text} text={text} />)}
        <li>Map: OpenFreeMap, OpenMapTiles, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors</li>
        <li>Notes and city lists: Wikivoyage and Wikipedia contributors, shortened, CC BY-SA 4.0</li>
        <li>Photos: Wikimedia Commons contributors</li>
      </ul>

      <p className="settings-version t-tab">Boredone {version}{city.builtAt ? ` · ${city.name} places ${city.builtAt.slice(0, 10)}` : ""}</p>
    </div>
  );
}
