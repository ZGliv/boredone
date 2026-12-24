import {DRAFT_PREFIX, validateDraft} from "./drafts.js";
import {
  blankLibrary,
  validateOuting,
  validateBackup,
  VERSION,
  MAX_BACKUP_BYTES,
  checkCapacity,
  backupPayload,
} from "./model.js";
import { validateLibraryRecord, assertRecoveryTarget, exactJournalJSON } from "./journalRecovery.js";
let dbPromise;
function openDb() {
  if (dbPromise) return dbPromise;
  let failed = false;
  const attempt = new Promise((resolve, reject) => {
    const fail = message => { failed = true; reject(new Error(message)); };
    if (!globalThis.indexedDB) {
      fail("This browser cannot store outings. Try a regular browser window with storage enabled.");
      return;
    }
    const req = indexedDB.open("boredone-private-journal", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("library");
    req.onerror = () => fail("Could not open your journal. Your browser may have storage disabled.");
    req.onblocked = () => fail("Close other Boredone tabs and reload to open your journal.");
    req.onsuccess = () => {
      const db = req.result;
      // A blocked open may succeed after its caller has already retried.
      if (failed) { db.close(); return; }
      const clear = () => { if (dbPromise === attempt) dbPromise = undefined; };
      db.onversionchange = () => { db.close(); clear(); };
      db.onclose = clear;
      resolve(db);
    };
  });
  dbPromise = attempt;
  attempt.catch(() => { if (dbPromise === attempt) dbPromise = undefined; });
  return attempt;
}
export async function readLibrary() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("library", "readonly"),
      req = tx.objectStore("library").get("current");
    let loaded;
    tx.oncomplete = () => resolve(loaded);
    tx.onabort = () => reject(new Error("Journal didn't load"));
    req.onsuccess = () => {
      const data = req.result;
      if (!data) { loaded = blankLibrary(); return; }
      try { loaded = validateLibraryRecord(data); }
      catch (error) { reject(error); }
    };
    req.onerror = () => reject(new Error("Journal didn't load"));
  });
}
export async function writeLibrary(outings, revision, draftId, draftStamp) {
  checkCapacity(outings);
  outings.forEach(validateOuting);
  if (
    new Blob([JSON.stringify(backupPayload({ outings }), null, 2)]).size >
    MAX_BACKUP_BYTES
  )
    throw new Error(
      "Journal full at 50 MB. Not saved",
    );
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("library", "readwrite"),
      store = tx.objectStore("library"),
      req = store.get("current");
    let next;
    let conflict = false;
    let writeError;
    req.onsuccess = () => {
      if ((req.result?.revision || 0) !== revision) {
        conflict = true;
        tx.abort();
        return;
      }
      next = { version: VERSION, revision: revision + 1, outings };
      try {
        store.put(next, "current");
        if(draftId){
          const draft=store.get(DRAFT_PREFIX+draftId);
          draft.onsuccess=()=>{if(draft.result?.savedAt===draftStamp)store.delete(DRAFT_PREFIX+draftId);};
        }
      } catch (e) {
        writeError = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      // Tab notification is best effort; the transaction is already committed.
      let channel;
      try {
        if (typeof BroadcastChannel !== "undefined") {
          channel = new BroadcastChannel("boredone-journal");
          channel.postMessage("changed");
        }
      } catch { /* A restricted tab must still report its successful save. */ }
      finally { try { channel?.close(); } catch {} }
      resolve(next);
    };
    tx.onabort = () =>
      reject(
        new Error(
          conflict
            ? "Changed in another tab"
            : (writeError || tx.error)?.name === "QuotaExceededError"
              ? "Out of space. Not saved"
              : "Not saved",
        ),
      );
    tx.onerror = () => {};
  });
}
// One transaction preserves the untouched record and installs the validated
// backup. A failed retention write, quota failure or conflict commits neither.
const RECOVERY_PREFIX = 'recovery:';
export async function restoreDamagedLibrary(outings, expected) {
  const safe = validateBackup({ app: 'boredone', version: VERSION, outings });
  if (new Blob([JSON.stringify(backupPayload({ outings: safe }), null, 2)]).size > MAX_BACKUP_BYTES)
    throw Error('Backup is over 50 MB. Nothing changed.');
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('library', 'readwrite'), store = tx.objectStore('library');
    const req = store.get('current');
    let next, retained, failure;
    req.onsuccess = () => {
      try {
        assertRecoveryTarget(req.result, expected);
        const retainedAt = new Date().toISOString();
        retained = { original: req.result, retainedAt };
        // add(), not put(): even a key collision cannot replace an earlier copy.
        store.add(retained, RECOVERY_PREFIX + retainedAt + ':' + crypto.randomUUID());
        next = { version: VERSION, revision: Number.isSafeInteger(req.result.revision) && req.result.revision >= 0 && req.result.revision < Number.MAX_SAFE_INTEGER ? req.result.revision + 1 : 1, outings: safe };
        store.put(next, 'current');
      } catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => {
      let channel;
      try { channel = new BroadcastChannel('boredone-journal'); channel.postMessage('changed'); } catch {} finally { try { channel?.close(); } catch {} }
      resolve({ library: next, retained });
    };
    tx.onabort = () => reject((failure || tx.error)?.name === 'QuotaExceededError'
      ? Error('Not enough device space to retain the original and restore the backup. Nothing changed.')
      : failure || Error('Recovery did not finish. Nothing changed. Try again.'));
    tx.onerror = () => {};
  });
}
export async function readRetainedOriginal() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('library', 'readonly');
    const req = tx.objectStore('library').openCursor(IDBKeyRange.bound(RECOVERY_PREFIX, RECOVERY_PREFIX + '\uffff'), 'prev');
    let retained = null;
    req.onsuccess = () => { retained = req.result?.value || null; };
    tx.oncomplete = () => resolve(retained);
    tx.onabort = () => reject(Error('The retained original could not be read. Try again.'));
    req.onerror = () => reject(Error('The retained original could not be read. Try again.'));
  });
}
// An explicit guest erase covers current outings, drafts and retained originals.
// Capture before confirmation; re-read the same scope in the deletion transaction.
function readDeviceEntries(store, receive) {
  const keys = store.getAllKeys(), values = store.getAll();
  values.onsuccess = () => receive(keys.result.flatMap((key, i) => {
    const value = values.result[i], draft = typeof key === 'string' && key.startsWith(DRAFT_PREFIX);
    // Kept in older drafts, and undefined in one written once.
    if (draft) delete value?.previousSavedAt;
    return key === 'current' || draft || (typeof key === 'string' && key.startsWith(RECOVERY_PREFIX)) ? [[key, value]] : [];
  }));
}
export async function prepareDeviceErase() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('library', 'readonly'); let snapshot, failure;
    readDeviceEntries(tx.objectStore('library'), entries => {
      try { snapshot = { entries, fingerprint: exactJournalJSON(entries) }; }
      catch (error) { failure = error; tx.abort(); }
    });
    tx.oncomplete = () => resolve(snapshot);
    tx.onabort = () => reject(failure || Error('Device data could not be checked. Nothing changed.'));
  });
}
export async function eraseDeviceJournal(expected) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('library', 'readwrite'), store = tx.objectStore('library'); let next, failure;
    readDeviceEntries(store, entries => {
      try {
        if (!expected || exactJournalJSON(expected.entries) !== expected.fingerprint || exactJournalJSON(entries) !== expected.fingerprint)
          throw Error('Device data changed. Review it and try deleting again. Nothing changed.');
        const current = entries.find(([key]) => key === 'current')?.[1];
        if (current) validateLibraryRecord(current);
        for (const [key] of entries) if (key !== 'current') store.delete(key);
        next = { version: VERSION, revision: (current?.revision || 0) + 1, outings: [] };
        store.put(next, 'current');
      } catch (error) { failure = error; tx.abort(); }
    });
    tx.oncomplete = () => {
      let channel;
      try { channel = new BroadcastChannel('boredone-journal'); channel.postMessage('changed'); } catch {} finally { try { channel?.close(); } catch {} }
      resolve(next);
    };
    tx.onabort = () => reject(failure || Error('Device data was not deleted. Nothing changed. Try again.'));
    tx.onerror = () => {};
  });
}
export async function resizePhoto(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error(
      "JPEG, PNG or WebP only",
    );
  if (file.size > 20 * 1024 * 1024)
    throw new Error("Photo over 20 MB");
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error("Photo didn't open"));
      img.src = url;
    });
    if (
      !image.naturalWidth ||
      image.naturalWidth * image.naturalHeight > 80000000
    )
      throw new Error("Photo too large");
    const ratio = Math.min(
        1,
        1600 / Math.max(image.naturalWidth, image.naturalHeight),
      ),
      canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photos not supported here");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    let data = canvas.toDataURL("image/jpeg", 0.78);
    if (data.length > 1400000) data = canvas.toDataURL("image/jpeg", 0.55);
    if (data.length > 1400000)
      throw new Error("Photo too large");
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Each draft is read on its own, so one that cannot be read never hides the
// others; unread says how many there were. Newest first.
export function readableDrafts(rows,options) {
  const drafts=rows.flatMap(row=>{try{return [validateDraft(row,options)];}catch{return [];}}).sort((a,b)=>b.savedAt.localeCompare(a.savedAt));
  return {drafts,unread:rows.length-drafts.length};
}
// Deletes those that cannot be read, and only those, from a store of drafts.
export function dropUnread(store,range,options) {
  const req=store.openCursor(range);
  req.onsuccess=()=>{const row=req.result;if(!row)return;if(readableDrafts([row.value],options).unread)row.delete();row.continue();};
}
export async function deleteUnreadDrafts() {
  const db=await openDb();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('library','readwrite');
    dropUnread(tx.objectStore('library'),IDBKeyRange.bound(DRAFT_PREFIX,DRAFT_PREFIX+'\uffff'));
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(Error('Draft not discarded'));
  });
}
// Drafts share the existing database, but never replace the committed library.
export async function readDrafts() {
  const db=await openDb();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('library','readonly');
    const req=tx.objectStore('library').getAll(IDBKeyRange.bound(DRAFT_PREFIX,DRAFT_PREFIX+'\uffff'));
    let records;
    req.onsuccess=()=>{records=readableDrafts(req.result);};
    tx.oncomplete=()=>resolve(records);
    tx.onabort=()=>reject(Error('Drafts didn’t load'));
  });
}
export async function writeDraft(record) {
  const {previousSavedAt,...safe}=validateDraft(record),db=await openDb();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('library','readwrite'),store=tx.objectStore('library');
    let error;
    const req=store.getAll(IDBKeyRange.bound(DRAFT_PREFIX,DRAFT_PREFIX+'\uffff'));
    req.onsuccess=()=>{
      const existing=req.result.find(r=>r?.id===safe.id);
      if(existing && existing.savedAt!==previousSavedAt){error=Error('Changed in another tab');tx.abort();return;}
      const others=req.result.filter(r=>r?.id!==safe.id);
      if(others.length>=10 || new Blob([JSON.stringify([...others,safe])]).size>MAX_BACKUP_BYTES){error=Error('10 drafts max');tx.abort();return;}
      store.put(safe,DRAFT_PREFIX+safe.id);
    };
    tx.oncomplete=()=>resolve(safe);
    tx.onabort=()=>reject(error||Error('Draft not saved'));
    tx.onerror=()=>{};
  });
}
export async function deleteDraft(id, expectedStamp) {
  const db=await openDb();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('library','readwrite'),store=tx.objectStore('library'),req=store.get(DRAFT_PREFIX+id);
    req.onsuccess=()=>{if(req.result && req.result.savedAt!==expectedStamp){tx.abort();return;}store.delete(DRAFT_PREFIX+id);};
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(Error('Draft not discarded'));
  });
}
