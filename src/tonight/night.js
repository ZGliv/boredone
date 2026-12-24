// What this night remembers, on this device and until 5 am, when its date (the
// key) changes: {night, refused: what "Not tonight" was said to, as {id, place};
// asked: the plans of the night before you were asked about}. Not part of the
// journal; "Delete everything" takes it too (SettingsPage).
const KEY = "boredone.tonight.v1";
let kept = null; // While storage is full or shut off: until the app closes.
const list = (value) => (Array.isArray(value) ? value : []);

export function readNight(night) {
  let value = kept;
  if (!value) try { value = JSON.parse(localStorage.getItem(KEY)); } catch { /* Nothing to go by. */ }
  if (value?.night !== night) return { night, refused: [], asked: [] };
  return { night, refused: list(value.refused).filter((row) => row && typeof row.id === "string"), asked: list(value.asked) };
}
export function writeNight(value) {
  try { localStorage.setItem(KEY, JSON.stringify(value)); kept = null; } catch { kept = value; }
}
export function forgetNight() {
  kept = null;
  try { localStorage.removeItem(KEY); } catch { /* It was never written. */ }
}
