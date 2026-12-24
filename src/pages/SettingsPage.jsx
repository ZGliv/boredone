// Settings: what is kept on this device, backups, the account, deleting it
// all, and who made the map and lists (their licences ask for it). Takes no
// props; reads useApp() (src/app/AppContext.js). Reached from You.
import React, { useState } from "react";
import AccountPanel, { syncLabel } from "../AccountPanel";
import { useApp } from "../app/AppContext";
import { tally } from "../app/outings";
import { Button, PageHead } from "../ui";
import { displayDate as longDate } from "../model";
import { forgetNight } from "../tonight/night.js";
import { version } from "../../package.json";
import "./SettingsPage.css";

// "Text (https://x)" -> text with the URL as a link.
function License({ text }) {
  const parts = text.split(/\s*\((https:\/\/[^)\s]+)\)/);
  return <li>{parts.map((part, i) => (i % 2 ? <React.Fragment key={i}> <a href={part} target="_blank" rel="noreferrer">{new URL(part).hostname.replace(/^www\./, "")}</a></React.Fragment> : part))}</li>;
}

// Choosing a backup: a file field that looks like the button it is.
function Choose({ kind, disabled, onChange, children }) {
  return (
    <label className={`choose btn btn-${kind}${disabled ? " is-disabled" : ""}`}>
      {children}
      <input className="sr-only" type="file" accept="application/json,.json" onChange={onChange} disabled={disabled} />
    </label>
  );
}

export default function SettingsPage() {
  const { account, journal, backup, ready, canEdit, outings, city, store, drafts, toast, confirm, forgetAlbums } = useApp();
  const [erasing, setErasing] = useState(false);
  const owner = !!account?.owner;
  const here = tally(outings), any = outings.length || drafts.length || journal.draftError || journal.retainedOriginal;

  async function eraseDevice() {
    try {
      if (store.prepareErase && store.erase) {
        const snapshot = await store.prepareErase();
        const retained = snapshot.entries.filter(([key]) => key.startsWith('recovery:')).length;
        const pending = snapshot.entries.filter(([key]) => key.startsWith('draft:')).length;
        const records = snapshot.entries.find(([key]) => key === 'current')?.[1]?.outings?.length || 0;
        // Counted from the snapshot that is about to go, not from the screen.
        const goes = tally(records === outings.length ? outings : [], [[records === outings.length ? 0 : records, "place"], [pending, "unfinished entry", "unfinished entries"], [retained, "old copy", "old copies"]]);
        if (!(await confirm("Delete everything?", { action: "Delete", detail: `${goes ? `${goes}. ` : ""}There is no undo.` }))) return;
        setErasing(true);
        await journal.erase(snapshot);
      } else {
        if (!(await confirm("Delete everything?", { action: "Delete", detail: `${here ? `${here}. ` : ""}There is no undo.` }))) return;
        setErasing(true);
        await journal.commit([]);
        for (const draft of drafts) await store.deleteDraft(draft.id, draft.savedAt);
        await journal.refreshDrafts();
      }
      forgetAlbums();
      forgetNight();
      toast("Deleted");
      // The button goes with what it deleted.
      requestAnimationFrame(() => document.querySelector(".page-settings .page-title")?.focus({ preventScroll: true }));
    } catch (e) {
      journal.setStorageError(e.message);
    } finally {
      setErasing(false);
    }
  }

  return (
    <div className="settings">
      <PageHead title="Settings" back={["you", "You"]} />
      <section className="card" aria-label="Your places">
        <h2 className="settings-here">{here || (ready && !journal.recovery ? "Nothing kept yet" : "Your places")}</h2>
        {journal.recovery ? <>
          <p>Your places on this device could not be read. Choose a Boredone backup to put in their place, or download the original data.</p>
          <div className="actions">
            <Choose kind="main" onChange={backup.importFile}>Choose a backup</Choose>
            <Button kind="plain" onClick={backup.exportOriginal}>Download the original</Button>
          </div>
        </> : <>
          <p>{here && `${syncLabel(account, journal.library.sync)}. `}A backup is one file with every visit, plan, saved place and photo, your ranking, and the places you swapped.</p>
          <div className="actions">
            {here && <Button disabled={!ready} onClick={backup.exportJournal}>Save a backup</Button>}
            <Choose kind="plain" disabled={!canEdit} onChange={backup.importFile}>Add from a backup</Choose>
          </div>
          {journal.retainedOriginal && <>
            <p>The original data from the last recovery is still on this device. It is kept to be safe; it cannot be added back as a backup.</p>
            <div className="actions"><Button kind="plain" onClick={backup.exportOriginal}>Download the original</Button></div>
          </>}
        </>}
      </section>

      {account && <AccountPanel account={account} library={journal.library} onChanged={journal.load} onExport={backup.exportJournal} />}

      {!owner && !!any && <section className="card" aria-label="Delete">
        <h2>Delete everything</h2>
        <p>Everything you keep on this device goes: visits, plans, saved places, photos and your ranking. There is no undo.</p>
        <div className="actions"><Button kind="plain" className="settings-delete" disabled={!canEdit || erasing} onClick={eraseDevice}>{erasing ? "Deleting" : "Delete everything"}</Button></div>
      </section>}

      <section>
        <h2 className="group-title">Sources</h2>
        <ul className="settings-sources note">
          {(city.licences || []).map((text) => <License key={text} text={text} />)}
          <li>Notes and city lists: Wikivoyage and Wikipedia contributors, shortened, CC BY-SA 4.0. Some sights: Wikidata</li>
          <li>Photos: Wikimedia Commons contributors, credited on each place’s page</li>
          <li>Map: OpenFreeMap, OpenMapTiles, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors</li>
          <li>Boredone {version}{city.builtAt ? `, ${city.name} places from ${longDate(city.builtAt.slice(0, 10))}` : ""}</li>
        </ul>
      </section>
    </div>
  );
}
