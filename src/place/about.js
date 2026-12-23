// A few lines about a place from its English Wikipedia article, fetched when
// its page opens. Which article is known for certain (its Wikidata entry or
// title), never guessed from a name; with none, or offline, there is nothing.
import { useEffect, useState } from "react";

const asked = new Map();
const json = async (url) => { const answer = await fetch(url); if (!answer.ok) throw new Error("No article"); return answer.json(); };

// {q, title} for a place that has an entry; null for the others.
export function articleOf(place) {
  if (place?.title) return { title: place.title };
  if (place?.source === "Wikipedia" && place.sourceUrl) return { title: decodeURIComponent(place.sourceUrl.split("/wiki/")[1] || "") };
  const q = /^al:.+:(Q\d+)$/.exec(place?.id || "")?.[1];
  return q ? { q } : null;
}

// Wikipedia leaves a gap where it takes out a name in another script.
export const tidy = (text) => text.replace(/ ?\([\s,;]*\)/g, "").replace(/ +([,.;:])/g, "$1");
async function read({ q, title }) {
  if (q) {
    const found = await json(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${q}&props=sitelinks&sitefilter=enwiki&format=json&origin=*`);
    title = found.entities?.[q]?.sitelinks?.enwiki?.title;
  }
  if (!title) return null;
  const page = await json(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`);
  return page.type === "standard" && page.extract ? { text: tidy(page.extract), url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}` } : null;
}

export default function useAbout(place) {
  const article = articleOf(place), key = article ? article.q || article.title : "";
  const [about, setAbout] = useState(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    if (!asked.has(key)) { const job = read(article); job.catch(() => asked.delete(key)); asked.set(key, job); }
    asked.get(key).then((found) => { if (live) setAbout(found); }, () => {});
    return () => { live = false; };
  }, [key]);
  return about;
}
