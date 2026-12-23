// Map photos for city places. Pure: no React, no DOM.
//
// The old hand-made Pittsburgh guide (src/preloaded.js) carries two kinds of
// venue photo, both already reduced into one sprite atlas of 96 px pin cells
// and a content-hashed card preview each (src/data/photo-previews.json):
//   licensed  openly licensed Commons photos (author, licence, source page)
//   website   reviewed photos from the venue's own website (source page, brand)
// scripts/build-place-photos.mjs keeps just the guide records that have one,
// with the photo's full original source record, in src/data/place-photos.json,
// so a city load does not have to pull in the whole guide.

// The photo a guide record shows, or null. Licensed first: its credit is the
// clearest. A website photo is dropped when the guide has blocked the site.
export function guidePhoto(record, previews) {
  const preview = (photo) => (photo?.url ? previews.photos[photo.originalUrl || photo.url] : null);
  if (record.photo?.license && preview(record.photo)) return { kind: "licensed", ...preview(record.photo), credit: record.photo };
  if (!record.websiteBlocked && record.websitePhoto && preview(record.websitePhoto)) return { kind: "website", ...preview(record.websitePhoto), credit: record.websitePhoto };
  return null;
}

// The compact index the build script writes. Places: one per guide id.
export function photoIndex(guidePlaces, previews) {
  const seen = new Set(), places = [];
  for (const record of guidePlaces) {
    if (seen.has(record.id)) continue;
    const photo = guidePhoto(record, previews);
    if (!photo) continue;
    seen.add(record.id);
    places.push({ id: record.id, name: record.name, lat: record.lat, lng: record.lng, photo: { kind: photo.kind, index: photo.index, card: photo.card, credit: photo.credit } });
  }
  return { atlas: previews.atlas, columns: previews.columns, rows: previews.rows, places };
}

// One line of credit for a photo, as the place sheet shows it.
//   licensed: {text: "Cbaile19", href: Commons page, licence: "CC0", licenceHref}
//   website:  {text: "originaloysterhouse.com", href: the page it came from}
export function photoCredit(photo) {
  const credit = photo?.credit;
  if (!credit) return null;
  if (photo.kind === "licensed") return { text: credit.author || "Wikimedia Commons", href: credit.sourceUrl || "", licence: credit.license || "", licenceHref: credit.licenseUrl || "" };
  let site = "";
  try { site = siteName(new URL(credit.sourceUrl).hostname); } catch { /* No source page: name the business instead. */ }
  const text = site || credit.author || "Venue website";
  return { text: credit.scope === "brand" ? `${text} (brand photo)` : text, href: credit.sourceUrl || "", licence: "", licenceHref: "" };
}

// "media.thecapitalgrille.com" -> "thecapitalgrille.com"; keeps "x.co.uk" whole.
function siteName(host) {
  const parts = host.split(".");
  const keep = parts.length > 2 && parts.at(-2).length <= 3 && parts.at(-1).length === 2 ? 3 : 2;
  return parts.slice(-keep).join(".");
}

// The picture to show about `width` px wide: Commons has it ready in a few
// sizes; any other photo has the one card.
const WIDTHS = [120, 250, 330, 500, 960];
export function photoSrc(photo, width) {
  if (photo?.heavy && width < 500) return "";
  if (photo?.site) return siteThumb(photo.site, WIDTHS.find((w) => w >= width) || 960);
  if (!photo?.commons) return photo?.card || "";
  return commonsThumb(photo.commons, WIDTHS.find((w) => w >= width) || 960);
}
const COMMONS = "https://upload.wikimedia.org/wikipedia/commons/";
const commonsThumb = (path, width) => `${COMMONS}thumb/${path}/${width}px-${path.split("/").pop()}`;
// A listed place's photo as its city file has it ([path, author, licence],
// scripts/albums/photos.mjs), in the shape every screen reads. Without the
// author, the credit is the photo's own page there, which names them.
export function commonsPhoto([path, author = "", license = ""]) {
  const cc = /^CC BY(-SA)? (\d\.\d)(?: ([a-z]{2,3}))?$/i.exec(license);
  const licenseUrl = cc ? `https://creativecommons.org/licenses/by${(cc[1] || "").toLowerCase()}/${cc[2]}/${cc[3] ? `${cc[3].toLowerCase()}/` : ""}` : /^CC0/i.test(license) ? "https://creativecommons.org/publicdomain/zero/1.0/" : "";
  return { kind: "licensed", commons: path, remoteKey: photoKey(path), pin: commonsThumb(path, 120), card: commonsThumb(path, 500),
    credit: { url: COMMONS + path, sourceUrl: `https://commons.wikimedia.org/wiki/File:${path.split("/").pop()}`, author, license, licenseUrl, cropped: true } };
}
// The picture a place's own website shares ([address, 1 when other sites may
// draw it, 1 when it is too big a download for a list], scripts/albums/sites.mjs). It is the business's, not openly
// licensed, and is credited to the site it came from. Only one that may be
// drawn, and that comes small, goes in a map pin.
export function sitePhoto([address, shared, heavy], website, name) {
  const small = siteThumb(address, 120);
  return { kind: "website", site: address, ...(heavy && small === address && { heavy: true }), card: siteThumb(address, 500), ...(shared && small !== address && { remoteKey: photoKey(address), pin: small }), credit: { sourceUrl: website, author: name } };
}
// The big website builders make a picture any size; the rest have the one.
export function siteThumb(address, width) {
  let url;
  try { url = new URL(address); } catch { return address; }
  if (url.hostname === "images.squarespace-cdn.com") { url.searchParams.set("format", `${width <= 120 ? 100 : width <= 330 ? 300 : width <= 500 ? 500 : 1000}w`); return url.href; }
  if (url.hostname === "cdn.shopify.com") { url.searchParams.set("width", width); url.searchParams.delete("height"); return url.href; }
  const wix = url.hostname === "static.wixstatic.com" && /^\/media\/[^/]+/.exec(url.pathname)?.[0];
  if (wix) return `${url.origin}${wix}/v1/fill/w_${width},h_${Math.round(width * 0.75)},al_c,q_80/photo.jpg`;
  return address;
}
// A short name for a picture, safe in the map's image names.
export function photoKey(url) {
  let hash = 2166136261;
  for (const ch of url) { hash ^= ch.codePointAt(0); hash = Math.imul(hash, 16777619) >>> 0; }
  return hash.toString(36);
}
