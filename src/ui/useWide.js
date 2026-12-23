import { useSyncExternalStore } from "react";

// Whether the screen is wide enough for cards beside the map (as in the CSS).
const query = () => matchMedia("(min-width: 900px)");
const watch = (changed) => { const q = query(); q.addEventListener("change", changed); return () => q.removeEventListener("change", changed); };
export default function useWide() { return useSyncExternalStore(watch, () => query().matches); }
