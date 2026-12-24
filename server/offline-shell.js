import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

const photos = JSON.parse(readFileSync(new URL('../src/data/photo-previews.json',import.meta.url)));
// Install the usable app first. The full-size public guide photos are on no
// screen now: those already kept still open, and only a page of an older
// version still asks for the rest. No API responses or private journal data
// enter these caches.
export function offlineShellPlugin() {
  return {
    name: "boredone-offline-shell", apply: "build",
    generateBundle(_options, bundle) {
      const publicFiles = [photos.atlas, "/manifest.webmanifest", "/app-icons-v2/icon-32.png", "/app-icons-v2/icon-180.png", "/app-icons-v2/icon-192.png", "/app-icons-v2/icon-512.png"];
      const guidePhotos = readdirSync(new URL("../public/guide-photos/",import.meta.url)).filter(name => /\.(jpg|png|webp)$/.test(name)).map(name=>"/guide-photos/"+name);
      // City packs are large; only the default one installs with the shell.
      // Others are cached the first time they are opened.
      const isPack = name => /city-packs\//.test(bundle[name]?.facadeModuleId || "");
      const packs = Object.keys(bundle).filter(isPack);
      const later = packs.filter(name => !/city-packs\/pittsburgh\.json/.test(bundle[name].facadeModuleId));
      const assets = ["/index.html", ...Object.keys(bundle).filter(name => /\.(js|css|woff2)$/.test(name) && !later.includes(name)).map(name => "/" + name), ...publicFiles];
      const hash = createHash("sha256").update(JSON.stringify(assets)).update(readFileSync(new URL("../index.html", import.meta.url)));
      for (const file of publicFiles) hash.update(readFileSync(new URL("../public" + file, import.meta.url)));
      // A worker also inherits response security policy; rebuild its identity
      // when that policy changes so an older worker cannot retain it.
      hash.update(readFileSync(new URL("../vercel.json", import.meta.url)));
      const cache = "boredone-shell-v" + hash.digest("hex").slice(0,16);
      this.emitFile({type:"asset", fileName:"sw.js", source: `
const CACHE = ${JSON.stringify(cache)};
const PACKS = new Set(${JSON.stringify([...later.map(name => "/" + name), "/cities.json", "/towns.json"])});
const PACK_CACHE = 'boredone-city-packs-v1';
const ALBUM_CACHE = 'boredone-albums-v1';
const REMOTE_PHOTO_CACHE = 'boredone-commons-photos-v1';
let remotePhotoWrite=Promise.resolve();
const ASSETS = ${JSON.stringify(assets)};
const PHOTO_CACHE = 'boredone-photo-previews-v1';
const PHOTO_PATHS = new Set(${JSON.stringify([...new Set(Object.values(photos.photos).map(p=>p.card))])});
const MAX_PHOTOS = 128;
const GUIDE_CACHE = 'boredone-guide-photos-v1';
const GUIDE_PHOTOS = ${JSON.stringify(guidePhotos)};
let warming;
function warmGuides() {
  if (warming) return warming;
  warming = (async () => {
    const cache = await caches.open(GUIDE_CACHE);
    const queue = [...GUIDE_PHOTOS];
    async function next() {
      while (queue.length) {
        const path = queue.shift();
        try {
          if (await cache.match(path)) continue;
          const response = await fetch(path);
          if (response.ok && response.headers.get('content-type')?.startsWith('image/')) await cache.put(path,response);
        } catch {} // Optional photos cannot prevent offline journal access.
      }
    }
    await Promise.all([next(),next()]);
  })().catch(() => {}).finally(() => { warming = null; });
  return warming;
}
self.addEventListener('message', event => {
  if (event.data === 'warm-guide-photos') event.waitUntil(warmGuides());
});
let photoWrites = Promise.resolve();
function rememberPhoto(cache, request, response) {
  // Serialize eviction: concurrent image completions cannot exceed the bound.
  photoWrites = photoWrites.catch(() => {}).then(async () => {
    try {
      await cache.put(request, response);
      const keys = await cache.keys();
      for (const key of keys.slice(0, Math.max(0, keys.length - MAX_PHOTOS))) await cache.delete(key);
    } catch {} // Full/disabled browser storage must never hide a downloaded photo.
  });
  return photoWrites;
}
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    for (const key of keys.filter(key => key.startsWith('boredone-shell-v') && key !== CACHE)) {
      // Preserve photos downloaded by older releases before retiring their shell.
      try {
        const old = await caches.open(key), guides = await caches.open(GUIDE_CACHE);
        for (const path of GUIDE_PHOTOS) {
          if (await guides.match(path)) continue;
          const photo = await old.match(path);
          if (photo) await guides.put(path, photo);
        }
        await caches.delete(key);
      } catch {} // Keep the old cache if copying fails; never discard its photos.
    }
    try {const cache=await caches.open(PACK_CACHE);for(const request of await cache.keys())if(!PACKS.has(new URL(request.url).pathname))await cache.delete(request);}catch{}
    try {const cache=await caches.open(PHOTO_CACHE);for(const request of await cache.keys())if(!PHOTO_PATHS.has(new URL(request.url).pathname))await cache.delete(request);}catch{}
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  // Only user-viewed, openly licensed Commons photos. Never APIs, private
  // uploads or arbitrary image hosts. Attribution stays with the saved guide.
  if (event.request.destination === 'image' && ['upload.wikimedia.org','thumb.wikimedia.org'].includes(url.hostname)) {
    let finish; const written = new Promise(resolve => { finish=resolve; });
    event.waitUntil(written);
    event.respondWith((async()=>{ try {
      let cache;try{cache=await caches.open(REMOTE_PHOTO_CACHE);const hit=await cache.match(event.request);if(hit)return hit;}catch{}
      const response=await fetch(event.request);
      if(cache&&response.ok&&response.type!=='opaque'&&response.headers.get('Content-Type')?.startsWith('image/')) {
        const copy=response.clone();
        const write=remotePhotoWrite.then(async()=>{
          const bytes=await copy.arrayBuffer();if(bytes.byteLength>2000000)return;
          await cache.put(event.request,new Response(bytes,{status:200,headers:response.headers}));
          const keys=await cache.keys();for(const key of keys.slice(0,Math.max(0,keys.length-300)))await cache.delete(key);
        }).catch(()=>{});
        remotePhotoWrite=write;await write;
      }
      return response;
    } finally { finish(); } })());return;
  }
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (GUIDE_PHOTOS.includes(url.pathname)) {
    let finish; const written = new Promise(resolve => { finish=resolve; });
    event.waitUntil(written);
    event.respondWith((async () => {
      try {
        let cache;
        try { cache=await caches.open(GUIDE_CACHE); const hit=(await cache.match(url.pathname)) || (await caches.match(url.pathname)); if(hit)return hit; } catch {}
        const response=await fetch(event.request);
        if(cache && response.ok && response.headers.get('content-type')?.startsWith('image/')) {
          try { await cache.put(url.pathname,response.clone()); } catch {}
        }
        return response;
      } finally { finish(); }
    })());
  } else if (PHOTO_PATHS.has(url.pathname)) {
    // One lifetime promise includes the write, even when the response is handed
    // to the page early. Cache failures fall back to ordinary network delivery.
    let finishWrite;const written=new Promise(resolve=>{finishWrite=resolve;});event.waitUntil(written);
    event.respondWith((async()=>{
      try {
        let cache;try {cache=await caches.open(PHOTO_CACHE);const hit=await cache.match(url.pathname);if(hit)return hit;}catch{}
        const response=await fetch(event.request);
        if(cache&&response.ok&&response.headers.get('content-type')?.startsWith('image/')) {
          rememberPhoto(cache,url.pathname,response.clone()).finally(finishWrite);finishWrite=null;
        }
        return response;
      } finally {if(finishWrite)finishWrite();}
    })());
  } else if (url.pathname.startsWith('/albums/')) {
    // Fresh lists when online; the ones you have opened, when not.
    event.respondWith((async () => {
      let cache; try { cache = await caches.open(ALBUM_CACHE); } catch {}
      try {
        const response = await fetch(event.request);
        if (response.ok && response.headers.get('content-type')?.includes('json')) { if (cache) event.waitUntil(cache.put(url.pathname, response.clone()).catch(() => {})); return response; }
        return (await cache?.match(url.pathname)) || response;
      } catch (error) { const kept = await cache?.match(url.pathname); if (kept) return kept; throw error; }
    })());
  } else if (PACKS.has(url.pathname)) {
    // Packs and the directory use content versions. Keep older city search
    // usable offline until the replacement has downloaded successfully.
    let finish;const written=new Promise(resolve=>{finish=resolve;});event.waitUntil(written);
    event.respondWith((async()=>{try{
      const key=url.pathname+url.search,isDirectory=['/cities.json','/towns.json'].includes(url.pathname);
      const validDirectory=async response=>{
        try{const rows=await response.clone().json();return Array.isArray(rows)&&rows.length>0&&rows.every(row=>Array.isArray(row)&&/^\\d+$/.test(String(row[0]))&&typeof row[1]==='string'&&Number.isFinite(row[5])&&Math.abs(row[5])<=85&&Number.isFinite(row[6])&&Math.abs(row[6])<=180);}catch{return false;}
      };
      let cache;try{cache=await caches.open(PACK_CACHE);const hit=await cache.match(key);if(hit){if(!isDirectory||await validDirectory(hit))return hit;await cache.delete(key);}}catch{}
      const fallback=async()=>{
        if(!isDirectory||!cache)return null;
        for(const prior of (await cache.keys()).filter(request=>new URL(request.url).pathname===url.pathname).reverse()){
          const hit=await cache.match(prior);if(hit&&await validDirectory(hit))return hit;await cache.delete(prior);
        }
        return null;
      };
      let response;try{response=await fetch(event.request);}catch(error){const prior=await fallback();if(prior)return prior;throw error;}
      if(!response.ok){const prior=await fallback();return prior||response;}
      if(isDirectory&&!await validDirectory(response)){const prior=await fallback();return prior||new Response('City search is unavailable.',{status:502});}
      if(cache)try{
        await cache.put(key,response.clone());
        if(isDirectory)for(const prior of await cache.keys()){const previous=new URL(prior.url);if(previous.pathname===url.pathname&&previous.pathname+previous.search!==key)await cache.delete(prior);}
      }catch{}
      return response;
    }finally{finish();}})());
  } else if (event.request.mode === 'navigate') {
    const fallback = () => caches.open(CACHE).then(cache => cache.match('/index.html'));
    event.respondWith(fetch(event.request).then(response => response.status >= 500 ? fallback() : response).catch(fallback));
  } else if (ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.pathname)) || fetch(event.request)));
  }
});
`});
    },
  };
}
