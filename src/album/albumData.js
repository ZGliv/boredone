// Loading albums, and the two small things kept on this device: swaps and
// rank order. Neither is part of the journal, so neither can damage it.
const memo = new Map();
export function loadJson(url) {
  if (!memo.has(url)) {
    const job = fetch(url).then((response) => { if (!response.ok) throw new Error("This list didn't load."); return response.json(); });
    memo.set(url, job);
    job.catch(() => memo.delete(url));
  }
  return memo.get(url);
}
export const loadAlbumIndex = () => loadJson("/albums/index.json");
export const loadAlbum = (id) => loadJson(`/albums/${encodeURIComponent(id)}.json`);

function read(key) {
  try { const value = JSON.parse(localStorage.getItem(key)); return value && typeof value === "object" && !Array.isArray(value) ? value : {}; } catch { return {}; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage full: it still holds until the app closes. */ }
}
export const readSwaps = () => read("boredone.albums.v1");
export const writeSwaps = (value) => write("boredone.albums.v1", value);
export const readRanks = () => read("boredone.ranks.v1");
export const writeRanks = (value) => write("boredone.ranks.v1", value);
