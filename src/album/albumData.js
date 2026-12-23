// Loading albums, and the two small things kept on this device: swaps and
// rank order. Neither is part of the journal, so neither can damage it.
const memo = new Map();
function loadJson(url) {
  if (!memo.has(url)) {
    const job = fetch(url).then((response) => { if (!response.ok) throw Object.assign(new Error("This list didn't load."), { status: response.status }); return response.json(); });
    memo.set(url, job);
    job.catch(() => memo.delete(url));
  }
  return memo.get(url);
}
export const loadAlbumIndex = () => loadJson("/albums/index.json");
export const loadAlbum = (id) => loadJson(`/albums/${encodeURIComponent(id)}.json`);
// Not every city has more ([]; the dev server answers with a page then), and
// the list stands without it when it does not come (null).
export const loadMore = (id) => loadJson(`/albums/more/${encodeURIComponent(id)}.json`).catch((error) => (error.status === 404 || error instanceof SyntaxError ? [] : null));

const plain = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
function read(key) {
  try { return plain(JSON.parse(localStorage.getItem(key))); } catch { return {}; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage full: it still holds until the app closes. */ }
}
// Another tab wrote it: read it again, or this tab would write its old copy
// back over it. Returns a way to stop.
function watch(key, again) {
  const heard = (e) => { if (e.key === key || e.key === null) again(); };
  window.addEventListener("storage", heard);
  return () => window.removeEventListener("storage", heard);
}
const SWAPS = "boredone.albums.v1", RANKS = "boredone.ranks.v1";
export const readSwaps = () => read(SWAPS);
export const writeSwaps = (value) => write(SWAPS, value);
export const watchSwaps = (again) => watch(SWAPS, again);
export const readRanks = () => read(RANKS);
export const writeRanks = (value) => write(RANKS, value);
export const watchRanks = (again) => watch(RANKS, again);

// The swaps in a backup, added to the ones here: {list: {key out: key in}}. A
// place swapped here stays as it is, and no spare goes in twice.
export function mergeSwaps(swaps, kept) {
  const all = new Map(Object.entries(swaps));
  for (const [id, pairs] of Object.entries(plain(kept))) {
    const mine = plain(all.get(id)), used = new Set(Object.values(mine));
    const more = Object.entries(plain(pairs)).filter(([out, spare]) => typeof spare === "string" && spare && !Object.hasOwn(mine, out) && !used.has(spare));
    if (more.length) all.set(id, { ...mine, ...Object.fromEntries(more) });
  }
  return Object.fromEntries(all);
}
