// Finding a place's spot by asking "Which did you like more?": each answer
// halves what is left of the places it could stand among. Pure.
//
//   start(list, kind)      list: {kind} for each, best first; kind: the new place's
//   answer(state, "new" | "old" | "close")   which one was liked more
// Both return {ask: which of the list to compare with next}, or once it is
// settled {at: the one it goes before}.
import { setOf } from "./kinds.js";

export const start = (list, kind = "") => step({ list, kind, lo: 0, hi: list.length });
export function answer(state, liked) {
  const { ask } = state;
  // Too close to call: right below the one shown.
  if (liked === "close") return { ...state, ask: null, at: ask + 1 };
  return step({ ...state, ...(liked === "new" ? { hi: ask } : { lo: ask + 1 }) });
}
// The middle one, unless one more like the new place is nearly as good a
// halfway point: a cafe is easier to hold against a cafe.
function step(state) {
  const { list, kind, lo, hi } = state, left = hi - lo;
  if (!left) return { ...state, ask: null, at: lo };
  const middle = (lo + hi) >> 1, third = [];
  for (let i = Math.ceil(lo + left / 3); i < hi - left / 3; i++) third.push(i);
  third.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  const like = (same) => third.find((i) => same(list[i].kind));
  return { ...state, at: null, ask: (kind ? like((k) => k === kind) ?? like((k) => k && setOf(k) === setOf(kind)) : null) ?? middle };
}
