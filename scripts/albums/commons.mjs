// What Wikimedia Commons says about a picture: where it is, who made it and
// whether it is free to use. One request at a time, unhurried, as they ask.
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function request(url, { headers, tries = 8, ...options } = {}) {
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const response = await fetch(url, { ...options, headers: { "User-Agent": "city-album-builder/0.1", ...headers }, signal: AbortSignal.timeout(60000) });
      const body = response.ok ? await response.json() : null;
      if (body && !body.error) return body;
      await wait((Number(response.headers.get("retry-after")) || 5 * 2 ** attempt) * 1000);
    } catch { await wait(1000 * 2 ** attempt); }
  }
  throw new Error(`No answer from ${new URL(url).host}`);
}
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
// Saved as it goes, so a stopped run carries on.
export async function each(list, size, run, label, save) {
  const jobs = chunks(list, size);
  let done = 0;
  for (const job of jobs) {
    await run(job);
    if (++done % 20 === 0) { console.log(label, done, "of", jobs.length); save(); }
    await wait(700);
  }
  save();
}

export const plain = (html = "") => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&(nbsp|#160);/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
// The author's name out of what Commons wraps round it; "" when nobody is named.
const WRAPPED = [
  /^No machine-readable author provided\. (.+?)(?:~\w+)? assumed/i, /^[\s.]*(?:The )?original uploader was (.+?) at /i,
  /^(?:This )?(?:photo|photograph|image|picture|illustration|file)(?: or media)? (?:was )?(?:taken|made|created)(?: or created)? by (.+?) ?(?:\.(?: |$)|$)/i,
  /^Please attribute as:? ["“]([^"”]+)/i, /^https?:\/\/www\.flickr\.com\/(?:people|photos)\/([^/]+)\/?$/i,
  /^Photo ©(?: \d{4})? by ([^[(]+?) *(?:[[(]|$)/i, /^me \( ?w:User:(\S+) ?\)/i,
];
// What comes with a name but is no part of it: "User:", "( talk ) 16:29, 18 June 2008", an address, a note on the camera.
const TRIMMED = /^photo: |\b(?:\w\w:)?user: ?|\s*\( ?talk\b.*$|\s*\( ?\S+@\S+ ?\)|\s+this photo was taken\b.*$/gi;
const NOBODY = /^((own work|see above|self|anonymous|author unknown|unknown( author)?( or not provided)?)[ .]*)+$|^(I would appreciate|feel free|you may select|this file is not in the public domain)\b/i;
export function credit(html) {
  const text = plain(html), name = (WRAPPED.map((form) => form.exec(text)?.[1]).find(Boolean) || text).replace(TRIMMED, "").trim();
  if (NOBODY.test(name)) return "";
  return name.length > 80 ? `${name.slice(0, 79).replace(/\s+\S*$/, "")}…` : name;
}
// cache.file[name]: [path, author, licence], or null when it can't be used.
export async function fileInfo(names, cache, save) {
  const wanted = [...new Set(names)].filter((n) => n && /\.(jpe?g|png)$/i.test(n) && !(n in cache.file));
  await each(wanted, 50, async (group) => {
    const { query } = await request(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", action: "query", prop: "imageinfo", iiprop: "url|size|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|Attribution|Credit", titles: group.map((n) => `File:${n}`).join("|") })}`);
    const from = new Map((query.normalized || []).map((r) => [r.to, r.from]));
    for (const n of group) cache.file[n] = null;
    for (const page of query.pages || []) {
      const info = page.imageinfo?.[0], title = (from.get(page.title) || page.title).replace(/^File:/, "");
      if (!info) continue;
      const meta = info.extmetadata || {}, licence = plain(meta.LicenseShortName?.value), author = credit(meta.Attribution?.value) || credit(meta.Artist?.value);
      const path = info.url.split("?")[0].split("/wikipedia/commons/")[1], shape = info.width / info.height;
      const free = /^(CC BY(-SA)?( \d\.\d)?( [a-z]{2,3})?|CC0|Public domain)$/i.test(licence);
      if (path && free && info.width >= 640 && shape > 0.45 && shape < 3.2 && (author || !/^CC BY/i.test(licence))) cache.file[title] = [path, author, licence];
    }
  }, "files", save);
}
