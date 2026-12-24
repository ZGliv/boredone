import { localDate, makeOuting } from "../model";
import { beganAsSave, planToSave } from "../saves";
import { markBeen } from "../been/been.js";
import { manualOuting } from "./outings";

// Writing the journal: saves, plans and visits. Recreated each render so
// every handler sees the current library.
//   put(outing)        insert or replace one record (saves, attaching a place, ...)
//   remove(outing)     delete after a confirm sheet; resolves true when removed.
//                      A plan that began as a save goes back to being one.
//   addPlan(place)     open the editor on a new (or the existing) plan
//   saveVisit(place)   open the editor on a new visit dated today
//   visit(outing)      open the editor turning a plan or save into a visit, dated
//                      today or the plan's own day once that has passed
//   edit(outing)       open the editor on an existing plan or visit
//   manual(memory)     open the editor on a blank plan or visit
//   been(rows, city)   write down every place ticked off, [{place, rating}], at
//                      once; throws when it can't, with nothing changed
//   saveOuting(...)    the editor's own save; not for screens

// What goes, by name: "Delete the plan for Gooski's". For a save with no place
// "Delete this note": a caption never becomes the sentence.
function deleteTitle(outing) {
  const name = outing?.place?.name;
  if (!name) return outing?.source?.url ? "Delete this link" : "Delete this note";
  return outing.status === "visited" ? `Delete this visit to ${name}` : outing.status === "planned" ? `Delete the plan for ${name}` : `Delete ${name} from Saved`;
}

export default function useOutingActions({ journal, account, setEditor, toast, confirm, visited }) {
  const { library, libraryRef, commit, setStorageError } = journal;
  async function saveOuting(outing, originalStamp, isNew, draftId, draftStamp) {
    const current = libraryRef.current.outings,
      existing = current.find((x) => x.id === outing.id);
    if (isNew && existing) throw new Error("Saved in another tab");
    if (!isNew && !existing) throw new Error("Deleted since you started this");
    if (!isNew && existing.updatedAt !== originalStamp) throw new Error("Changed since you started this");
    if (isNew && outing.status === "planned" && current.some((x) => x.status === "planned" && x.place?.id === outing.place?.id))
      throw new Error("Already planned");
    // A new visit is also the going that a save, or a plan not dated later, was for.
    const met = isNew && outing.status === "visited" ? current.filter((o) => o.place?.id && o.place.id === outing.place?.id && (o.status === "saved" || (o.status === "planned" && (!o.planDate || o.planDate <= outing.visitDate)))) : [];
    const source = met.find((o) => o.source)?.source;
    await commit(existing ? current.map((o) => (o.id === outing.id ? outing : o)) : [source ? { ...outing, source } : outing, ...current.filter((o) => !met.includes(o))], draftId, draftStamp);
    setEditor(null);
    if (outing.status !== "visited") toast("Planned");
    else if (existing?.status === "visited") toast("Saved");
    else visited(outing);
  }
  async function been(rows, city) {
    const { outings, made, undo } = markBeen(libraryRef.current.outings, rows, city);
    if (!made) return;
    await commit(outings);
    toast(`${made} ${made === 1 ? "place" : "places"} added`, { action: { label: "Undo", run: () => commit(undo(libraryRef.current.outings)).catch((e) => setStorageError(e.message)) } });
  }
  async function put(outing) {
    const current = libraryRef.current.outings;
    const next = current.some((o) => o.id === outing.id) ? current.map((o) => (o.id === outing.id ? outing : o)) : [outing, ...current];
    try {
      await commit(next);
      return true;
    } catch (e) {
      setStorageError(e.message);
      return false;
    }
  }
  function addPlan(place) {
    const existing = library.outings.find((x) => x.status === "planned" && x.place?.id === place.id);
    setEditor({ outing: existing || makeOuting(place), isNew: !existing });
  }
  function manual(memory = false) {
    setEditor({ isNew: true, outing: manualOuting(memory) });
  }
  function saveVisit(place) {
    setEditor({ isNew: true, outing: { ...makeOuting(place), status: "visited", visitDate: localDate() } });
  }
  function visit(outing) {
    const today = localDate(), day = outing.status === "planned" && outing.planDate;
    setEditor({ isNew: false, outing: { ...outing, status: "visited", visitDate: day && day < today ? day : today } });
  }
  function edit(outing) {
    setEditor({ isNew: false, outing });
  }
  async function remove(outing) {
    const saved = beganAsSave(outing);
    if (!(await confirm(`${deleteTitle(outing)}${account?.owner ? " everywhere" : ""}?`, { detail: saved ? "The place stays in Saved." : "" }))) return false;
    try {
      const current = libraryRef.current.outings, now = current.find((o) => o.id === outing.id);
      // The question was about a plan; another tab may have made it a visit since.
      if (now && now.status !== outing.status) throw new Error("Changed in another tab");
      await commit(saved ? current.map((o) => (o.id === outing.id ? planToSave(o) : o)) : current.filter((o) => o.id !== outing.id));
      await journal.dropDrafts(outing);
      toast(saved ? "Still saved" : "Deleted");
      return true;
    } catch (e) {
      setStorageError(e.message);
      return false;
    }
  }
  return { saveOuting, been, put, addPlan, manual, saveVisit, visit, edit, remove };
}
