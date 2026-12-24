// Words and dates for a visit, shared by the Journal, Saved and the visit
// sheet. Pure: no React, no storage.
import { isLongAgo, SOME_TIME } from "../model.js";

// Rating stored as 1-5. The visit sheet offers three; older records may hold
// 4 or 2 and keep their own word.
export const VERDICTS = [
  { value: 5, label: "Loved it" },
  { value: 3, label: "It was fine" },
  { value: 1, label: "Not again" },
];
const WORDS = { 5: "Loved it", 4: "Good", 3: "It was fine", 2: "Meh", 1: "Not again" };
export const verdictLabel = (rating) => WORDS[rating] || "";
// A visit in one line: "Dec 12, loved it, with Sam and Priya".
export function visitFacts(visit, day) {
  const verdict = verdictLabel(visit.rating), names = (visit.with || "").split(",").map((s) => s.trim()).filter(Boolean);
  const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return [day, verdict && verdict[0].toLowerCase() + verdict.slice(1), who && `with ${who}`].filter(Boolean).join(", ");
}

// "2026-11" -> "November 2026"; groups are newest first as given.
export function byMonth(memories) {
  const groups = [];
  for (const memory of memories) {
    const key = memory.visitDate.slice(0, 7);
    if (groups.at(-1)?.month !== key) groups.push({ month: key, items: [] });
    groups.at(-1).items.push(memory);
  }
  return groups;
}
export function monthName(month, now = new Date()) {
  if (isLongAgo(month)) return SOME_TIME;
  const date = new Date(`${month}-01T12:00:00`);
  return date.toLocaleDateString("en-US", date.getFullYear() === now.getFullYear() ? { month: "long" } : { month: "long", year: "numeric" });
}
// One US date style everywhere: "Thu, Nov 12" in rows, "Thursday, Nov 12"
// on sheets, "Nov 12" as a bare fact. Another year adds the year.
const dayOf = (value) => new Date(`${value}T12:00:00`);
const md = (d, now) => `${d.toLocaleDateString("en-US", { month: "short" })} ${d.getDate()}${d.getFullYear() === now.getFullYear() ? "" : `, ${d.getFullYear()}`}`;
export function shortDay(value, now = new Date()) {
  if (!value) return "";
  if (isLongAgo(value)) return SOME_TIME;
  const d = dayOf(value);
  return `${d.toLocaleDateString("en-US", { weekday: "short" })}, ${md(d, now)}`;
}
export function longDay(value, now = new Date()) {
  if (!value) return "";
  if (isLongAgo(value)) return SOME_TIME;
  const d = dayOf(value);
  return `${d.toLocaleDateString("en-US", { weekday: "long" })}, ${md(d, now)}`;
}
export function factDate(value, now = new Date()) {
  return isLongAgo(value) ? SOME_TIME : value ? md(dayOf(value), now) : "";
}

// Companions are stored comma-separated in `with`.
export function toggleName(value, name) {
  const list = (value || "").split(",").map((s) => s.trim()).filter(Boolean);
  const i = list.findIndex((n) => n.toLowerCase() === name.toLowerCase());
  if (i >= 0) list.splice(i, 1);
  else list.push(name.trim());
  return list.join(", ");
}
export const hasName = (value, name) => (value || "").split(",").some((s) => s.trim().toLowerCase() === name.toLowerCase());
