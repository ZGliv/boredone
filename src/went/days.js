// Days in words for a visit and a plan. Pure.
import { isLongAgo, localDate, SOME_TIME } from "../model.js";
import { factDate } from "../done/boardView.js";

const dayOf = (value) => new Date(`${value}T12:00:00`);
const shift = (value, days) => { const d = dayOf(value); d.setDate(d.getDate() + days); return localDate(d); };
const named = (value, options) => dayOf(value).toLocaleDateString("en-US", options);

// "Today, December 22", "Yesterday, December 21", "Thursday, November 12".
export function visitDay(value, today = localDate()) {
  if (!value) return "";
  if (isLongAgo(value)) return SOME_TIME;
  const first = value === today ? "Today" : value === shift(today, -1) ? "Yesterday" : named(value, { weekday: "long" });
  return `${first}, ${named(value, { month: "long", day: "numeric" })}${value.slice(0, 4) === today.slice(0, 4) ? "" : `, ${value.slice(0, 4)}`}`;
}
// The same in a word or two: "Today", "Yesterday", "Nov 12".
export const shortVisitDay = (value, today = localDate()) => (value === today ? "Today" : value === shift(today, -1) ? "Yesterday" : factDate(value, dayOf(today)));
// When a plan is for: "Tonight", "Friday" this week, else "Jan 9".
export function planDay(value, today) {
  if (!value) return "";
  if (value === today) return "Tonight";
  return value > today && value < shift(today, 7) ? named(value, { weekday: "long" }) : factDate(value, dayOf(today));
}
