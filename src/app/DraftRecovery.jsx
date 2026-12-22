import React from "react";
import { outingLabel } from "../saves";
import Shape from "../shapes/Shape";
import { Row, Word, useConfirm } from "../ui";

// Unfinished editor drafts saved on this device, shown in the Journal.
export default function DraftRecovery({ store, drafts, unread, draftError, setDraftError, refreshDrafts, canEdit, setEditor }) {
  const confirm = useConfirm();
  async function discard(draft) {
    if (!(await confirm("Discard this draft?", { action: "Discard" }))) return;
    try { await store.deleteDraft(draft.id, draft.savedAt); refreshDrafts(); } catch (e) { setDraftError(e.message); }
  }
  async function discardUnread() {
    if (!(await confirm(`Discard ${unread === 1 ? "the one" : `the ${unread}`} that could not be read?`, { action: "Discard", detail: "There is no undo." }))) return;
    try { await store.deleteUnreadDrafts(); refreshDrafts(); } catch (e) { setDraftError(e.message); }
  }
  return (
    <>
      {draftError && <p className="page-error" role="alert">{draftError}</p>}
      {unread > 0 && <Word side="left" className="under-slab" disabled={!canEdit} onClick={discardUnread}>{unread === 1 ? "Discard it" : "Discard them"}</Word>}
      {drafts.length > 0 && (
        <section>
          <h2 className="t-caps">Unfinished</h2>
            {drafts.map((d) => {
              const { place, photos, status } = d.outing, name = place ? place.name || "No name yet" : outingLabel(d.outing);
              return (
                <div className="plan" key={d.id}>
                  <Row lead={place ? <Shape place={place} size={56} /> : null} title={name}
                    detail={[status === "visited" ? "A visit" : "A plan", photos.length > 0 && `${photos.length} ${photos.length === 1 ? "photo" : "photos"}`].filter(Boolean).join(", ")} />
                  <div className="words plan-words">
                    <Word disabled={!canEdit} aria-label={`Carry on with ${name}`} onClick={() => setEditor({ outing: d.outing, isNew: d.isNew, recovery: d })}>Carry on</Word>
                    <Word disabled={!canEdit} aria-label={`Discard ${name}`} onClick={() => discard(d)}>Discard</Word>
                  </div>
                </div>
              );
            })}
        </section>
      )}
    </>
  );
}
