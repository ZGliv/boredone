// Your ranking of one city as a link: "#with/1.<packed>0". All of it stands
// after the #, which a browser keeps to itself: no server ever sees it. The 1
// is the version, and the 0 at the end shows a link that was cut short.
//
// Packed is text, a line each: the city, the name, then the places, best first.
//   city   its list's id, or for a town without a list "!id, name, detail, lat, lng"
//   place  5 loved it, 3 fine, 1 not again; then its key on that list, or
//          "!name, kind, lat, lng" (tabs between, no lat and lng when typed by hand)
// Nothing else goes in. What comes out was written by someone else: it is
// refused unless it is exactly what pack would have written, and it never
// holds a web address.
import { validCity } from "../city/worldCities.js";
import { normalizeKind } from "../venues.js";

// A name of MAX_BY letters leaves the title room for the city.
export const MOST = 100, MAX_LINK = 8000, MAX_BY = 24;
const MAX_TEXT = 65536, MAX_NAME = 180;
// A place's name in its list's file (stampKey), which is one of plain letters.
const KEY = /^[\p{L}\p{M}\p{N}-]{1,120}$/u;
const no = (why) => Object.assign(new Error(why), { why });

// One line, without the marks that turn text around.
export const clean = (value, max = MAX_NAME) => String(value ?? "").replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, max).replace(/[\ud800-\udbff]$/, "").trim();
export const cleanName = (value) => clean(value, MAX_BY);
const kindOf = (value) => { const kind = normalizeKind(value); return /^[a-z_]{1,40}$/.test(kind) ? kind : ""; };

async function through(stream, bytes, most = Infinity) {
  const writer = stream.writable.getWriter(), reader = stream.readable.getReader(), parts = [];
  // What is wrong with the bytes is heard from the reader.
  writer.write(bytes).catch(() => {}); writer.close().catch(() => {});
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) { reader.cancel().catch(() => {}); throw no("damaged"); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
const toLetters = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const toBytes = (letters) => Uint8Array.from(atob(letters.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

// list: the id of its written list, or city: {id, name, detail, center} without
// one. rows: [{tier, name, kind, lat, lng}], and key for one on that list.
export async function pack({ list, city, by, rows }) {
  if (typeof CompressionStream === "undefined") throw no("old");
  const point = ({ lat, lng }) => (Number.isFinite(lat) && Number.isFinite(lng) ? [lat.toFixed(4), lng.toFixed(4)] : []);
  const lines = [list || `!${[city.id, clean(city.name), clean(city.detail, 200), ...point(city.center)].join("\t")}`, cleanName(by),
    ...rows.slice(0, MOST).map((row) => row.tier + (list && KEY.test(row.key || "") ? row.key : `!${[clean(row.name), kindOf(row.kind), ...point(row)].join("\t")}`))];
  const link = `1.${toLetters(await through(new CompressionStream("deflate"), new TextEncoder().encode(lines.join("\n"))))}0`;
  if (link.length > MAX_LINK) throw no("long");
  return link;
}

// -> {list or city, by, rows}, or throws with why: "damaged", "newer" (made by
// a later version) or "old" (a browser that cannot unpack it).
export async function unpack(link) {
  // A chat may put a full stop or a bracket right after it.
  const [, version, body] = /^([1-9]\d{0,3})\.([\w-]+)$/.exec(String(link).slice(0, MAX_LINK + 100).replace(/[^\w-]+$/, "")) || [];
  if (!version) throw no("damaged");
  if (version !== "1") throw no("newer");
  if (body.length > MAX_LINK || !body.endsWith("0")) throw no("damaged");
  if (typeof DecompressionStream === "undefined") throw no("old");
  let lines;
  try {
    const letters = body.slice(0, -1), bytes = toBytes(letters);
    if (toLetters(bytes) !== letters) throw no("damaged");
    lines = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await through(new DecompressionStream("deflate"), bytes, MAX_TEXT)).split("\n");
  } catch { throw no("damaged"); }
  const [place, by, ...rows] = lines;
  const sure = (ok) => { if (!ok) throw no("damaged"); };
  const point = (lat, lng) => {
    sure([lat, lng].every((n) => /^-?\d{1,3}\.\d{4}$/.test(n)) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180);
    return { lat: Number(lat), lng: Number(lng) };
  };
  sure(cleanName(by) === by && rows.length > 0 && rows.length <= MOST);
  const whole = { by, rows: rows.map((row) => {
    const tier = Number(row[0]), rest = row.slice(1);
    sure([5, 3, 1].includes(tier));
    if (rest[0] !== "!") { sure(KEY.test(rest) && place[0] !== "!"); return { tier, key: rest }; }
    const [name, kind, ...at] = rest.slice(1).split("\t");
    sure(name && clean(name) === name && kindOf(kind) === kind && (at.length === 0 || at.length === 2));
    return { tier, name, kind, ...(at.length && point(...at)) };
  }) };
  if (place[0] !== "!") { sure(/^[\p{L}\p{M}\d-]{1,80}$/u.test(place)); return { list: place, ...whole }; }
  const [id, name, detail, ...at] = place.slice(1).split("\t");
  sure(name && clean(name) === name && clean(detail, 200) === detail && at.length === 2);
  const center = point(...at), city = { id, name, detail, center, radiusKm: Math.abs(center.lat) >= 65 ? 1.5 : 3, nearby: true };
  sure(validCity(city));
  return { city, ...whole };
}

// The part of a pasted text that is such a link, or null when there is none.
// Only this is taken from it, never the address it stands in.
export const linkIn = (text) => /#with\/(\S*)/.exec(text)?.[1] ?? null;
export const linkTo = (packed) => `${location.origin}/#with/${packed}`;
// "Zack's Pittsburgh".
export const whose = (by, city) => `${by ? `${by}'s` : "A friend's"} ${city}`;
