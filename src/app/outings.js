import { localDate } from "../model.js";

// Pure helpers shared by the journal pages. No React, no storage.
export function sortPlans(outings) {
  return outings
    .filter((o) => o.status === "planned")
    .sort(
      (a, b) =>
        (a.planDate || "9999").localeCompare(b.planDate || "9999") ||
        b.createdAt.localeCompare(a.createdAt),
    );
}
export function sortMemories(outings) {
  return outings
    .filter((o) => o.status === "visited")
    .sort(
      (a, b) =>
        b.visitDate.localeCompare(a.visitDate) ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
}
// What there is, in words: "5 visits, 7 saved places and 2 plans"; "" for
// nothing. more: other counted things to say after them.
const some = (n, one, many = `${one}s`) => (n ? [`${n.toLocaleString("en-US")} ${n === 1 ? one : many}`] : []);
export function tally(outings, more = []) {
  const of = (status) => outings.filter((o) => o.status === status).length;
  const parts = [...some(of("visited"), "visit"), ...some(of("saved"), "saved place"), ...some(of("planned"), "plan"), ...more.flatMap((args) => some(...args))];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] || "";
}
export function manualOuting(memory = false) {
  const stamp = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    place: {
      id: "manual-" + crypto.randomUUID(),
      name: "",
      address: "",
      category: "",
      source: "You",
      sourceUrl: "",
      website: "",
      hours: "",
      fee: "",
      access: "",
    },
    status: memory ? "visited" : "planned",
    planDate: "",
    visitDate: memory ? localDate() : "",
    notes: "",
    with: "",
    rating: 0,
    photos: [],
    createdAt: stamp,
    updatedAt: stamp,
  };
}
