import { useState } from "react";
import { mergeOutings } from "../model";
import { download } from "./routes";
import { exactJournalJSON } from "../journalRecovery.js";
import { localDate } from "../model.js";

// Exporting the journal to a JSON file and merging one back in.
export default function useBackup({ store, account, journal, setMessage }) {
  const { library, libraryRef, commit, load, setStorageError } = journal;
  const [importing, setImporting] = useState(null),
    [importBusy, setImportBusy] = useState(false);
  async function exportJournal() {
    try {
      download(store.backup(library),store.backupLimit);
      setMessage("Backup downloaded");
    } catch (e) {
      setStorageError(e.message);
    }
  }
  async function exportOriginal() {
    try {
      const retained = journal.recovery ? { original: journal.recovery.original } : await store.readRetainedOriginal();
      if (!retained) throw Error('No retained original was found. Nothing changed.');
      exactJournalJSON(retained.original);
      download({ app: 'boredone-recovery-original', version: 1, ...retained }, Infinity, `boredone-original-${localDate()}.json`);
      setMessage('Original data downloaded');
    } catch (e) { setStorageError(e.message); }
  }
  async function importFile(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    const recovery = !account?.owner ? journal.recovery : null;
    try {
      if (file.size > store.backupLimit)
        throw new Error(`Backup is over ${store.backupLimit/1024/1024} MB.`);
      const incoming = store.validateBackup(JSON.parse(await file.text()));
      if (recovery) { setStorageError(''); setImporting({ incoming, count: incoming.length, recovery }); return; }
      if(account?.owner){setImporting({incoming,count:incoming.length});return;}
      const preview = mergeOutings(libraryRef.current.outings, incoming);
      setImporting({
        incoming,
        added: preview.added,
        updated: preview.updated,
        count: incoming.length,
      });
    } catch (e) {
      setStorageError(
        e instanceof SyntaxError
          ? "Not a Boredone backup. Nothing changed."
          : e.message,
      );
    }
  }
  async function restore() {
    setImportBusy(true);
    try {
      if (importing.recovery) {
        await journal.recover(importing.incoming, importing.recovery);
        setImporting(null); setMessage('Journal restored. Original retained on this device.'); return;
      }
      if(account?.owner){
        const result=await store.importLegacy(importing.incoming,libraryRef.current.revision);
        await load();setImporting(null);setStorageError('');setMessage(`Imported ${result.imported.added}`);return;
      }
      const merged = mergeOutings(
        libraryRef.current.outings,
        importing.incoming,
      );
      await commit(merged.outings);
      setImporting(null);
      setStorageError("");
      setMessage(`Merged: ${merged.added} new, ${merged.updated} updated`);
    } catch (e) {
      setStorageError(e.message);
    } finally {
      setImportBusy(false);
    }
  }
  return { importing, setImporting, importBusy, exportJournal, exportOriginal, importFile, restore };
}
