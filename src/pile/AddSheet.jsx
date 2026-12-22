import React, { useRef, useState } from "react";
import { Button, Sheet, Word } from "../ui";

const canPaste = () => typeof navigator !== "undefined" && !!navigator.clipboard?.readText && window.isSecureContext;
const Reading = () => <span className="pile-reading">Reading</span>;

// One field: a link, words, or both. onSubmit(value) resolves when the save
// is stored and looked up; the sheet shows "Reading" meanwhile.
export function AddSheet({ onSubmit, onClose }) {
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const field = useRef(null);
  async function paste() {
    try {
      const value = await navigator.clipboard.readText();
      if (value) setText(value.trim());
    } catch { /* Clipboard refused; the field is still there. */ }
    field.current?.focus();
  }
  async function submit(event) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try { await onSubmit(text); } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <Sheet title="Save a place" onClose={onClose} className="pile-sheet">
      <form className="pile-form" onSubmit={submit}>
        <label className="field">
          <span>A link, a caption or a name</span>
          <textarea id="pile-add-input" ref={field} data-autofocus rows={3} maxLength={4000} value={text} disabled={busy}
            onChange={(event) => { setText(event.target.value); setError(""); }}
            onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit(event); }} />
        </label>
        {error && <p className="pile-error" role="alert">{error}</p>}
        {canPaste() && !text && <Word side="left" onClick={paste}>Paste</Word>}
        <Button type="submit" ink disabled={!text.trim() || busy}>{busy ? <Reading /> : "Save"}</Button>
      </form>
    </Sheet>
  );
}

// A link with no words: ask for them, once, in one field.
export function CaptionSheet({ source, onSubmit, onClose }) {
  const [text, setText] = useState(""), [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try { await onSubmit(text.trim()); } finally { setBusy(false); }
  }
  return (
    <Sheet title="What was it?" onClose={onClose} className="pile-sheet">
      <p className="pile-from">{source}</p>
      <form className="pile-form" onSubmit={submit}>
        <label className="field">
          <span>Its name, or what the post says</span>
          <input id="pile-caption-input" data-autofocus value={text} disabled={busy} maxLength={2000}
            onChange={(event) => setText(event.target.value)} />
        </label>
        <Word side="left" onClick={onClose}>Keep as a note</Word>
        <Button type="submit" ink disabled={!text.trim() || busy}>{busy ? <Reading /> : "Look it up"}</Button>
      </form>
    </Sheet>
  );
}
