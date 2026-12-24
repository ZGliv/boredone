import React, { useRef, useState } from "react";
import { Button, Sheet } from "../ui";

const canPaste = () => typeof navigator !== "undefined" && !!navigator.clipboard?.readText && window.isSecureContext;
const Reading = () => <span className="pile-reading">Reading</span>;

// One field: a link, words, or both. onSubmit(value) resolves when the save
// is stored and looked up; the sheet shows "Reading" meanwhile. Room for the
// longest link to a friend's list (src/friends/link.js) and the words with it.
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
    <Sheet title="Save a place" onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field">
          <span>A link, a caption or a name</span>
          <textarea id="pile-add-input" className="input" ref={field} data-autofocus rows={3} maxLength={9000} value={text} disabled={busy}
            onChange={(event) => { setText(event.target.value); setError(""); }}
            onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit(event); }} />
        </label>
        {error && <p className="error-line" role="alert">{error}</p>}
        <div className="actions">
          <Button type="submit" disabled={!text.trim() || busy}>{busy ? <Reading /> : "Save"}</Button>
          {canPaste() && !text && <Button kind="plain" onClick={paste}>Paste</Button>}
        </div>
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
    <Sheet title="What was it?" onClose={onClose}>
      <p className="note">{source}</p>
      <form onSubmit={submit}>
        <label className="field">
          <span>Its name, or what the post says</span>
          <input id="pile-caption-input" className="input" data-autofocus value={text} disabled={busy} maxLength={2000}
            onChange={(event) => setText(event.target.value)} />
        </label>
        <div className="actions">
          <Button type="submit" disabled={!text.trim() || busy}>{busy ? <Reading /> : "Look it up"}</Button>
          <Button kind="plain" onClick={onClose}>Keep as a note</Button>
        </div>
      </form>
    </Sheet>
  );
}
