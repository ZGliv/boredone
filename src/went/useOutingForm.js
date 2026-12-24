import { useEffect, useRef, useState } from "react";
import { MAX_PHOTOS, validateOuting } from "../model";
import { resizePhoto, writeDraft, deleteDraft } from "../storage";

const CONFLICT = /another tab|since you started/;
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
    [unkept, setUnkept] = useState(""),
    [busy, setBusy] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const draftId = useRef(recovery?.id || crypto.randomUUID());
  const lastDraftStamp = useRef(recovery?.savedAt);
  const timer = useRef(), writes = useRef(Promise.resolve()), ended = useRef(false), disposed = useRef(false), photoField = useRef(null);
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
    timer.current = setTimeout(() => { persist(draft).then(() => setUnkept(""), (e) => setUnkept(e.message)); }, 250);
    return () => clearTimeout(timer.current);
  }, [draft, dirty, draftsEnabled]);
  useEffect(() => {
    if (!dirty && !photoBusy) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, photoBusy]);
  // Off while photos were prepared, their field lost the focus.
  useEffect(() => { if (!photoBusy && photoField.current && document.activeElement === document.body) photoField.current.focus({ preventScroll: true }); }, [photoBusy]);

  function update(fields) {
    // It may have put right what was wrong. A changed original stays changed.
    setError((was) => (CONFLICT.test(was) ? was : ""));
    setDraft((d) => ({ ...d, ...fields }));
    setDirty(true);
  }
  // Leaving keeps what was typed as a draft; an untouched form leaves nothing
  // behind, nor does one whose plan was just deleted (keep false).
  async function dismiss(keep = true) {
    if (busy) return;
    clearTimeout(timer.current);
    ended.current = true;
    try {
      if (keep && draftsEnabled && (dirty || photoBusy)) { await persist(draft); onDraftsChanged(); }
      else {
        await writes.current.catch(() => {});
        if (draftsEnabled && (!recovery || !keep)) await draftStore.deleteDraft(draftId.current, lastDraftStamp.current);
        onDraftsChanged();
      }
    } catch { /* The draft stays listed; nothing in the journal changed. */ }
    onClose();
  }
  async function addPhotos(event) {
    const files = [...event.target.files];
    photoField.current = event.target;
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
    setError(""); setUnkept("");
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
  // unkept: why the draft could not be written, until it is.
  const shown = error || unkept;
  return { draft, update, error: shown, busy, photoBusy, dismiss, addPhotos, submit, conflict: CONFLICT.test(shown) };
}
