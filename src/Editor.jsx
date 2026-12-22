// The plan form. App renders <Editor> for plans and src/went/Went.jsx for
// visits, whenever actions.addPlan, edit, manual or openEditor ask. Closing it
// keeps an unfinished draft, listed in the Journal; only "Save plan" writes the
// journal.
import React, { useEffect } from "react";
import { Button, Sheet, Word } from "./ui";
import { tonightDate } from "./pile/pile";
import { visitDay } from "./went/days.js";
import { DayLine, NoteLine, TypedPlace, WithLine } from "./went/Fields";
import useOutingForm, { canEdit } from "./went/useOutingForm";
import "./editor.css";

export { canEdit };

export default function Editor(props) {
  const editable = canEdit(props);
  useEffect(() => { if (!editable) props.onClose?.(); }, [editable]);
  return editable ? <PlanForm {...props} /> : null;
}

function PlanForm(props) {
  const { people = [], isNew, outing, onDelete } = props;
  const { draft, update, error, busy, dismiss, submit } = useOutingForm(props);
  const typed = draft.place.source === "You", heading = isNew ? "New plan" : "Your plan";
  return (
    <Sheet title={typed ? heading : draft.place.name} canDismiss={!busy} onClose={dismiss} className="plan-sheet">
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          {typed && <TypedPlace place={draft.place} onChange={(place) => update({ place })} />}
          <DayLine label="When" words={draft.planDate === tonightDate() ? "Tonight" : visitDay(draft.planDate)} empty="Any day" value={draft.planDate} onChange={(planDate) => update({ planDate })} />
          <WithLine value={draft.with} people={people} onChange={(value) => update({ with: value })} />
          <NoteLine value={draft.notes} onChange={(notes) => update({ notes })} />
          {onDelete && <Word side="left" onClick={async () => { if (await onDelete(outing)) dismiss(false); }}>Delete</Word>}
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" ink disabled={busy}>{busy ? "Saving" : "Save plan"}</Button>
      </form>
    </Sheet>
  );
}
