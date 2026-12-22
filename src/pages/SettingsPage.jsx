// Settings: what is kept on this device, backups, the account, deleting it
// all, and who made the map and lists (their licences ask for it). Takes no
// props; reads useApp() (src/app/AppContext.js). Reached from You.
import React, { useState } from "react";
import AccountPanel, { syncLabel } from "../AccountPanel";
import { useApp } from "../app/AppContext";
import { tally } from "../app/outings";
import CityMaps, { useTowns } from "../album/CityMaps";
import SidePage from "../album/SidePage";
import { Button, Word } from "../ui";
import { displayDate as longDate } from "../model";
import { version } from "../../package.json";
import "./SettingsPage.css";

// "Text (https://x)" -> text with the URL as a link.
function License({ text }) {
  const parts = text.split(/\s*\((https:\/\/[^)\s]+)\)/);
  return <li>{parts.map((part, i) => (i % 2 ? <React.Fragment key={i}> <a href={part} target="_blank" rel="noreferrer">{new URL(part).hostname.replace(/^www\./, "")}</a></React.Fragment> : part))}</li>;
}

// Choosing a backup: a file field that looks like the word or slab it is.
function Choose({ slab, disabled, onChange, children }) {
  return (
    <label className={`choose ${slab ? "btn" : "word word-left"}${disabled ? " is-disabled" : ""}`}>
      {slab ? children : <span className="word-line"><span className="set">{children}</span></span>}
      <input className="sr-only" type="file" accept="application/json,.json" onChange={onChange} disabled={disabled} />
    </label>
  );
}
const Been = () => <CityMaps towns={useTowns().towns} />;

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
      toast("Deleted");
    } catch (e) {
      journal.setStorageError(e.message);
    } finally {
      setErasing(false);
    }
  }

  return (
    <SidePage title="Settings" credit={false} map={<Been />}>
      <section aria-label="Your places">
        <h2 className="set settings-here">{here || (ready && !journal.recovery ? "Nothing kept yet" : "Your places")}</h2>
        {journal.recovery ? <>
          <p>Your places on this device could not be read. Choose a Boredone backup to put in their place, or download the original data.</p>
          <Choose slab onChange={backup.importFile}>Choose a backup</Choose>
          <Word side="left" onClick={backup.exportOriginal}>Download the original</Word>
        </> : <>
          <p>{here && `${syncLabel(account, journal.library.sync)}. `}A backup is one file with every visit, plan, saved place and photo, your ranking, and the places you swapped.</p>
          {here && <Button disabled={!ready} onClick={backup.exportJournal}>Save a backup</Button>}
          <Choose disabled={!canEdit} onChange={backup.importFile}>Add from a backup</Choose>
          {journal.retainedOriginal && <>
            <p>The original data from the last recovery is still on this device. It is kept to be safe; it cannot be added back as a backup.</p>
            <Word side="left" onClick={backup.exportOriginal}>Download the original</Word>
          </>}
        </>}
      </section>

      {account && <AccountPanel account={account} library={journal.library} onChanged={journal.load} onExport={backup.exportJournal} />}

      <section>
        <h2 className="t-caps">Sources</h2>
        <ul className="settings-sources">
          {(city.licences || []).map((text) => <License key={text} text={text} />)}
          <li>Notes and city lists: Wikivoyage and Wikipedia contributors, shortened, CC BY-SA 4.0</li>
          <li>Photos: Wikimedia Commons contributors</li>
          <li>Map: OpenFreeMap, OpenMapTiles, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors</li>
          <li>Boredone {version}{city.builtAt ? `, ${city.name} places from ${longDate(city.builtAt.slice(0, 10))}` : ""}</li>
        </ul>
      </section>

      {!owner && !!any && <section aria-label="Delete">
        <Word side="left" disabled={!canEdit || erasing} onClick={eraseDevice}>{erasing ? "Deleting" : "Delete everything"}</Word>
      </section>}
    </SidePage>
  );
}
