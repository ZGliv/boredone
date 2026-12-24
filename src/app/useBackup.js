import { useState } from "react";
import { mergeOutings, NOT_BACKUP } from "../model";
import { download } from "./routes";
import { exactJournalJSON } from "../journalRecovery.js";
import { localDate } from "../model.js";

// The order comes on top of what a journal may hold, so a full one still fits.
const ORDER_BYTES = 1024 * 1024;

// Exporting the journal to a JSON file and merging one back in. Beside the
// journal the file holds your order, {ranks, swaps}: two keys that older files
// lack and older versions of the app pass over.
//   addOrder(file, ids): puts a file's order after the one here
export default function useBackup({ store, account, journal, setMessage, order, addOrder }) {
  const { library, libraryRef, commit, load, setStorageError } = journal;
  const [importing, setImporting] = useState(null),
    [importBusy, setImportBusy] = useState(false);
  async function exportJournal() {
    try {
      download({ ...store.backup(library), ...order }, store.backupLimit + ORDER_BYTES);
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
      if (file.size > store.backupLimit + ORDER_BYTES)
        throw new Error(`Backup is over ${store.backupLimit/1024/1024} MB.`);
      const kept = JSON.parse(await file.text()), incoming = store.validateBackup(kept), order = { ranks: kept.ranks, swaps: kept.swaps };
      setStorageError('');
      if (recovery) { setImporting({ incoming, order, count: incoming.length, recovery }); return; }
      if(account?.owner){setImporting({incoming,order,count:incoming.length});return;}
      const preview = mergeOutings(libraryRef.current.outings, incoming);
      setImporting({
        incoming, order,
        added: preview.added,
        updated: preview.updated,
        count: incoming.length,
      });
    } catch (e) {
      // Nothing is wrong with the journal, so nothing stays on the screen.
      setMessage(e instanceof SyntaxError ? NOT_BACKUP : e.message, { ms: 5000 });
    }
  }
  async function restore() {
    setImportBusy(true);
    try {
      if (importing.recovery) {
        await journal.recover(importing.incoming, importing.recovery);
        addOrder(importing.order);
        setImporting(null); setMessage('Journal restored. Original retained on this device.'); return;
      }
      if(account?.owner){
        const result=await store.importLegacy(importing.incoming,libraryRef.current.revision);
        await load();addOrder(importing.order,result.imported.ids);setImporting(null);setStorageError('');setMessage(`Imported ${result.imported.added}`);return;
      }
      const merged = mergeOutings(
        libraryRef.current.outings,
        importing.incoming,
      );
      await commit(merged.outings);
      addOrder(importing.order);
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
