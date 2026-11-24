import { useEffect, useRef, useState } from "react";
import { blankLibrary } from "../model";

// The saved (or demo) journal, its drafts, and keeping both fresh across tabs.
export default function useJournal(store, account) {
  const [drafts,setDrafts]=useState([]),[draftError,setDraftError]=useState('');
  async function refreshDrafts(){try{setDrafts(await store.readDrafts());setDraftError('');}catch(e){setDraftError(e.message);}}
  const [savedLibrary, setSavedLibrary] = useState(blankLibrary),
    [demoLibrary, setDemoLibrary] = useState(blankLibrary),
    [demoMode, setDemoMode] = useState(false),
    [ready, setReady] = useState(false),
    [storageError, setStorageError] = useState(""),
    [recovery, setRecovery] = useState(null),
    [retainedOriginal, setRetainedOriginal] = useState(null);
  const library = demoMode ? demoLibrary : savedLibrary;
  const canEdit = (ready || demoMode) && !account?.removal;
  const setLibrary = demoMode ? setDemoLibrary : setSavedLibrary;
  const libraryRef = useRef(library);
  libraryRef.current = library;
  const loadVersion = useRef(0);
  async function load() {
    const version = ++loadVersion.current;
    try {
      const data = await store.read();
      if (version !== loadVersion.current) return;
      setSavedLibrary(data);
      setRecovery(null);
      setReady(true);
      setStorageError("");
    } catch (e) {
      if (version !== loadVersion.current) return;
      if (e.code === 'DAMAGED_JOURNAL' || e.code === 'UNSUPPORTED_JOURNAL') {
        setReady(false);
        setRecovery(!account?.owner && store.restoreDamaged ? e.recovery || null : null);
      }
      setStorageError(e.message);
    }
    if (store.readRetainedOriginal) {
      try { const retained = await store.readRetainedOriginal(); if (version === loadVersion.current) setRetainedOriginal(retained); } catch { /* Retry is available from Settings. */ }
    }
  }
  useEffect(() => {
    load();refreshDrafts();
    let channel;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(store.channelName);
        channel.onmessage = () => {load();refreshDrafts();};
      }
    } catch { /* Storage still works when cross-tab messaging is restricted. */ }
    const refresh = () => { if (document.visibilityState === "visible") {load();refreshDrafts();} };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      try { channel?.close(); } catch {}
    };
  }, []);
  useEffect(()=>{if(account?.refresh){load();refreshDrafts();}},[account?.refresh]);
  async function commit(outings, draftId, draftStamp) {
    ++loadVersion.current;
    const next = demoMode
      ? { ...libraryRef.current, outings, revision: libraryRef.current.revision + 1 }
      : await store.save(outings, libraryRef.current.revision, {draftId,draftStamp});
    ++loadVersion.current;
    setLibrary(next);
    libraryRef.current = next;
    return next;
  }
  async function erase(expected) {
    ++loadVersion.current;
    const next = await store.erase(expected);
    ++loadVersion.current;
    setSavedLibrary(next); libraryRef.current = next;
    setDrafts([]); setRetainedOriginal(null); setRecovery(null); setReady(true); setStorageError('');
  }
  async function recover(outings, expected) {
    ++loadVersion.current;
    const result = await store.restoreDamaged(outings, expected);
    ++loadVersion.current;
    setSavedLibrary(result.library);
    libraryRef.current = result.library;
    setRetainedOriginal(result.retained);
    setRecovery(null); setReady(true); setStorageError('');
    return result.library;
  }
  return {
    recovery, retainedOriginal, recover, erase,
    drafts, draftError, setDraftError, refreshDrafts,
    library, libraryRef, setDemoLibrary, demoMode, setDemoMode,
    ready, canEdit, storageError, setStorageError, load, commit,
  };
}
