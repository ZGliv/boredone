#!/usr/bin/env node
// The picture a place's own website gives for sharing, for the places on the
// lists that have a website and no free photo. No AI. These are the business's
// own pictures, not openly licensed ones: they are kept apart from the others
// ("v" beside "p" in a city's file), so all of them can go at once.
//   node scripts/albums/sites.mjs read [city id ...]   the sites, kept in a cache
//   python3 scripts/albums/site_photos.py              which pictures are photos
//   node scripts/albums/sites.mjs write [city id ...]  -> public/albums/<id>.json
// read carries on where a stopped run left off, and asks again where a site
// did not answer.
import { lookup } from "node:dns/promises";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { extractWebsitePreview, fetchPublicPage, robotsAllows } from "../../server/site-previews.js";
import { cityFiles } from "./cities.mjs";
import { wait } from "./commons.mjs";

const DIR = new URL("../../public/albums/", import.meta.url), CACHE = new URL("../../node_modules/.cache/", import.meta.url);
const PAGES = new URL("site-pages.jsonl", CACHE), PHOTOS = new URL("site-photos.jsonl", CACHE);
const AGENT = "city-album-builder/0.1", AT_ONCE = 40, HEAVY = 900_000;
const [mode, ...named] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(new URL("index.json", DIR))).filter((r) => !named.length || named.includes(r[0]));
const files = await cityFiles(), readAlbum = (id) => JSON.parse(files.read(`${id}.json`));
const lines = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);

// Banners and backgrounds that passed for photos, found by eye: a part of each address.
const ADVERTS = [
  "hofbrauhausnewport.com/wp-content/uploads/hbh-holiday-website-hero",
  "hofbrauhauspittsburgh.com/wp-content/uploads/hbh-holiday-website-hero",
  "cathedralofhope.org/wp-content/uploads/2020/08/bkg-purple",
  "Year-EndAppealBanner",
  "vintage-paper-background-harolds",
  "csm_dh_topbanner_gavekort",
  "maybebar.cz/images/banner",
];

// Pages that belong to somebody else: social networks, maps, booking and reviews.
const NOT_OWN = /(^|\.)(facebook|instagram|twitter|x|tiktok|youtube|linkedin|tripadvisor|yelp|foursquare|booking|airbnb|expedia|agoda|opentable|google|goo|naver|kakao|wikipedia|wikivoyage|wikimedia|linktr|t|bit|archive)\.(com|org|ee|me|ly|gl|net|co\.\w\w|\w\w)$/i;
const site = (address) => { try { const url = new URL(address.replace(/^http:/i, "https:")); return NOT_OWN.test(url.hostname) ? null : url; } catch { return null; } };
const plain = (text) => String(text).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const COMMON = /^(the|restaurant|restaurante|ristorante|cafe|bar|hotel|museum|museo|musee|park|casa|city|national|grand|royal|saint)$/;

// A site is the place's when its name is in the address, or anywhere on the page.
function owns(place, url, html) {
  const host = plain(url.hostname), name = plain(place.n), words = place.n.split(/[\s,()'’/-]+/).map(plain).filter((w) => w.length >= 5 && !COMMON.test(w));
  if (name.length >= 4 && host.includes(name) || words.some((w) => host.includes(w))) return true;
  const page = plain(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/&amp;/g, "&"));
  return name.length >= 3 && page.includes(name);
}
// An address the business let go, now a gambling, escort or resale page. A
// casino, and a hotel or pub that mentions its own, is not one.
const TRADE = /\b(slots?|casinos?|kasino|gacor|togel|judi|jackpots?|maxwin|scatter|betting|sportsbook|escorts?|porn|bandar)\b|казино|(?<![а-яіїєґ])ставк|바카라|카지노|カジノ|娱乐城/gi;
const RESALE = /\b(expired|aged|premium) domain|domain (name )?(is )?for sale|\.\w{2,6} is for sale|\b(gacor|togel|maxwin|escorts?)\b|\w{3,}toto\b|казино/i;
function takenOver(place, url, html) {
  if (/casino|kasino|slot|racetrack|racecourse|казино/i.test(place.n) || /casino/i.test(url.hostname)) return false;
  const title = /<title[^>]*>([^<]*)/i.exec(html)?.[1] || "", text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
  return /(^|\.)(expireddomains|hugedomains|dan|sedo|afternic|fruits)\.\w+$/i.test(url.hostname) || RESALE.test(title) || (text.match(TRADE) || []).length >= 25;
}
async function look(place, url, robots) {
  if (!robotsAllows(robots, url.pathname, AGENT)) return { no: "robots" };
  try {
    const page = await fetchPublicPage(url.href, { maxBytes: 1500000, timeout: 12000, truncate: true, agent: AGENT });
    if (!/html/i.test(page.type)) return { no: "not a page" };
    const at = new URL(page.url), html = page.html.replace(/((?:content|src)\s*=\s*["'])http:\/\//gi, "$1https://");
    if (NOT_OWN.test(at.hostname)) return { no: "somebody else's page" };
    if (takenOver(place, at, html)) return { no: "taken over", gone: 1 };
    const found = extractWebsitePreview(html, page.url, { name: place.n }, { known: owns(place, at, html) });
    return found.candidates ? { page: page.url, title: found.title.slice(0, 120), from: found.candidates.slice(0, 5) } : { no: found.reason };
  } catch (error) { return { no: String(error.code || error.message).slice(0, 60) }; }
}

// No answer this time says nothing about the next.
const PASSING = /timed out|ECONN|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|EAI_AGAIN|socket|HTTP (429|5\d\d)/i;
async function read() {
  const have = new Set(lines(PAGES).filter((row) => !PASSING.test(row.no || "")).map((row) => row.u)), hosts = new Map();
  for (const row of rows) { const album = readAlbum(row[0]); for (const p of [...album.places, ...album.spares]) {
    if (p.p || !p.u || have.has(p.u)) continue;
    const url = site(p.u);
    if (!url) continue;
    have.add(p.u); hosts.set(url.hostname, [...(hosts.get(url.hostname) || []), { place: p, url }]);
  } }
  const queue = [...hosts.entries()], total = queue.length, started = Date.now(), count = { sites: 0, found: 0 };
  console.log([...hosts.values()].flat().length, "pages on", total, "sites");
  // Many sites at a time, but one page at a time from any of them.
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let job; (job = queue.shift());) {
      const [host, list] = job;
      const robots = await fetchPublicPage(`https://${host}/robots.txt`, { maxBytes: 200000, timeout: 8000, truncate: true, agent: AGENT }).then((r) => (/html/i.test(r.type) ? "" : r.html), () => "");
      for (const [i, { place, url }] of list.entries()) {
        if (i) await wait(1500);
        const answer = await look(place, url, robots);
        // Without a connection every site seems gone: stop, and note none of it.
        if (answer.no === "ENOTFOUND" && !(await lookup("commons.wikimedia.org").catch(() => null))) throw new Error("No internet connection. Run it again to carry on.");
        if (answer.from) count.found++;
        appendFileSync(PAGES, `${JSON.stringify({ u: place.u, n: place.n, k: place.k, ...answer })}\n`);
      }
      if (++count.sites % 500 === 0) console.log(count.sites, "of", total, "sites,", count.found, "with a picture,", `${Math.round((Date.now() - started) / 1000)}s`);
    }
  }));
  console.log("done:", count.sites, "sites,", count.found, "with a picture");
}

function write() {
  const photos = new Map(lines(PHOTOS).filter((row) => row.photo && !ADVERTS.some((part) => row.photo[0].includes(part))).map((row) => [row.u, row.bytes > HEAVY ? [row.photo[0], row.photo[1] || 0, 1] : row.photo])), used = new Map();
  // One picture for places of different names says nothing about any of them.
  for (const row of lines(PHOTOS)) if (row.photo) used.set(row.look, (used.get(row.look) || new Set()).add(row.n));
  for (const row of lines(PHOTOS)) if (row.photo && used.get(row.look).size > 1) photos.delete(row.u);
  const gone = new Set(lines(PAGES).filter((row) => row.gone).map((row) => row.u));
  // Nor does the picture of an address that several places share.
  const at = new Map(), albums = rows.map((row) => [row[0], readAlbum(row[0])]);
  for (const [, album] of albums) for (const p of [...album.places, ...album.spares]) if (photos.has(p.u)) at.set(p.u, (at.get(p.u) || new Set()).add(plain(p.n)));
  for (const [u, names] of at) if (names.size > 1) photos.delete(u);
  let given = 0, cities = 0, dropped = 0;
  for (const [id, album] of albums) {
    for (const p of [...album.places, ...album.spares]) { delete p.v; if (gone.has(p.u)) { delete p.u; dropped++; } const photo = !p.p && photos.get(p.u); if (photo) { p.v = photo; given++; } }
    if (files.keep(`${id}.json`, JSON.stringify(album))) cities++;
  }
  console.log(`${given} places got their own site's photo, ${dropped} lost a link to a site that is no longer theirs; ${cities} city files changed`);
}
await ({ read, write }[mode] || (() => { throw new Error("Say read or write."); }))();
