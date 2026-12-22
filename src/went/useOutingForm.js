import { useEffect, useRef, useState } from "react";
import { MAX_PHOTOS, validateOuting } from "../model";
import { resizePhoto, writeDraft, deleteDraft } from "../storage";

// These screens need a venue. A save with no place yet has nothing to edit
// here, so they close instead of rendering (Saved handles those).
export function canEdit(props) {
  return !!(props.recovery?.outing || props.outing)?.place;
}

// Writing down a plan or a visit, whichever screen it is typed on. Leaving
// keeps an unfinished one as a draft, listed in the Journal; only saving
// writes the journal, and never over a newer copy from another tab.
//   onSaved(saved): after the journal has it
//   conflict: another tab changed or deleted the original meanwhile
export default function useOutingForm({ outing, onClose, onSave, onSaved = () => {}, isNew = false, recovery, draftsEnabled = true, onDraftsChanged = () => {}, draftStore = { writeDraft, deleteDraft }, validate = validateOuting }) {
  const [draft, setDraft] = useState(() => structuredClone(recovery?.outing || outing)),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const draftId = useRef(recovery?.id || crypto.randomUUID());
  const lastDraftStamp = useRef(recovery?.savedAt);
  const timer = useRef(), writes = useRef(Promise.resolve()), ended = useRef(false), disposed = useRef(false);
  useEffect(() => { disposed.current = false; return () => { disposed.current = true; ended.current = true; clearTimeout(timer.current); }; }, []);

  function record(value) {
    return { version: 1, id: draftId.current, isNew, originalStamp: recovery?.originalStamp || outing.updatedAt,
      savedAt: new Date(Math.max(Date.now(), (Date.parse(lastDraftStamp.current) || 0) + 1)).toISOString(), previousSavedAt: lastDraftStamp.current, outing: value };
  }
  function persist(value) {
    const next = writes.current.catch(() => {})
      .then(() => { if (ended.current && disposed.current) throw Error("Editor closed."); return draftStore.writeDraft(record(value)); })
      .then((saved) => { lastDraftStamp.current = saved.savedAt; return saved; });
    writes.current = next;
    return next;
  }
  useEffect(() => {
    if (!draftsEnabled || !dirty || ended.current) return;
    timer.current = setTimeout(() => { persist(draft).catch((e) => setError(e.message)); }, 250);
    return () => clearTimeout(timer.current);
  }, [draft, dirty, draftsEnabled]);
  useEffect(() => {
    if (!dirty && !photoBusy) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, photoBusy]);

  function update(fields) {
    setDraft((d) => ({ ...d, ...fields }));
    setDirty(true);
  }
  // Leaving keeps what was typed as a draft; an untouched form leaves nothing
  // behind.
  async function dismiss() {
    if (busy) return;
    clearTimeout(timer.current);
    ended.current = true;
    try {
      if (draftsEnabled && (dirty || photoBusy)) { await persist(draft); onDraftsChanged(); }
      else {
        await writes.current.catch(() => {});
        if (draftsEnabled && !recovery) await draftStore.deleteDraft(draftId.current, lastDraftStamp.current);
        onDraftsChanged();
      }
    } catch { /* The draft stays listed; nothing in the journal changed. */ }
    onClose();
  }
  // Back, by button or by swipe, leaves the form the way its own way out does:
  // it gets a step of its own in the history, taken back when it closes.
  const leave = useRef(dismiss);
  leave.current = dismiss;
  useEffect(() => {
    history.pushState({ form: true }, "");
    let gone = false;
    const back = () => { gone = true; leave.current(); };
    window.addEventListener("popstate", back);
    return () => { window.removeEventListener("popstate", back); if (!gone && history.state?.form) history.back(); };
  }, []);
  async function addPhotos(event) {
    const files = [...event.target.files];
    event.target.value = "";
    if (files.length + draft.photos.length > MAX_PHOTOS) { setError(`${MAX_PHOTOS} photos max`); return; }
    setPhotoBusy(true);
    setError("");
    const rejected = [];
    for (const file of files) {
      try { const photo = await resizePhoto(file); setDraft((d) => ({ ...d, photos: [...d.photos, photo] })); setDirty(true); }
      catch (e) { rejected.push(e.message); }
    }
    if (rejected.length) setError(rejected.join(" "));
    setPhotoBusy(false);
  }
  // separate: keep both, when another tab changed the original meanwhile.
  async function submit(event, separate = false) {
    event?.preventDefault();
    if (busy || photoBusy) return;
    setBusy(true);
    setError("");
    try {
      const next = validate({ ...draft, ...(separate ? { id: crypto.randomUUID(), createdAt: new Date().toISOString() } : {}), updatedAt: new Date().toISOString() }, outing);
      clearTimeout(timer.current);
      ended.current = true;
      await writes.current.catch(() => {});
      await onSave(next, recovery?.originalStamp || outing.updatedAt, separate || isNew, draftsEnabled ? draftId.current : undefined, lastDraftStamp.current);
      onSaved(next);
      onDraftsChanged();
    } catch (e) {
      ended.current = false;
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return { draft, update, error, busy, photoBusy, dismiss, addPhotos, submit, conflict: /another tab/.test(error) };
}
