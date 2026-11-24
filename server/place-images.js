import { distanceKm, searchInput } from './discovery.js';
import { normalizePhoto } from './editorial.js';

const UA = 'Bordone/0.8 (attributed city and venue imagery; https://boredone.vercel.app)';
const LANGUAGES = { PT:'pt', BR:'pt', JP:'ja', DE:'de', AT:'de', CH:'de', FR:'fr', BE:'fr', ES:'es', MX:'es', AR:'es', CO:'es', IT:'it', NL:'nl', PL:'pl', CZ:'cs', KR:'ko', TW:'zh', CN:'zh', GR:'el', TR:'tr', SE:'sv', NO:'no', DK:'da', FI:'fi', ID:'id', VN:'vi', TH:'th', RU:'ru', UA:'uk' };
const nameKey = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const bitmap = name => /\.(jpg|jpeg|png|webp)$/i.test(name || '') && !/\b(flag|logo|coat.of.arms|emblem|locator.map)\b/i.test(name);
const cityPoint=input=>({lat:input.cityLat??input.lat,lng:input.cityLng??input.lng});
const point = page => page.coordinates?.find(p => p.globe === 'earth' || !p.globe);

// City pictures are city pictures, never substituted for a venue. Require
// the named city's article and a nearby coordinate; reject namesakes.
export function selectCityArticle(pages, input) {
  const key = nameKey(input.city);
  return pages.filter(page => {
    const p = point(page);
    return nameKey(page.title) === key && p && distanceKm(cityPoint(input), {lat:p.lat,lng:p.lon}) < 20 && bitmap(page.pageimage);
  }).sort((a,b) => distanceKm(cityPoint(input),{lat:point(a).lat,lng:point(a).lon}) - distanceKm(cityPoint(input),{lat:point(b).lat,lng:point(b).lon}))[0] || null;
}

// GeoNames identity is stronger than a Wikipedia title suffix. Still require
// an exact label/alias and a nearby Earth coordinate; never choose namesakes.
const claimValues=(entity,property)=>(entity.claims?.[property]||[]).filter(c=>c.rank!=='deprecated'&&c.mainsnak?.snaktype==='value').sort((a,b)=>(b.rank==='preferred')-(a.rank==='preferred')).map(c=>c.mainsnak.datavalue?.value);
export function selectWikidataCity(entities,input) {
  if(!/^\d{1,12}$/.test(input.geonames||''))return null;
  const identified=entities.filter(entity=>/^Q\d+$/.test(entity.id||'')&&claimValues(entity,'P1566').includes(input.geonames));
  if(identified.length!==1)return null;
  const matches=identified.filter(entity=>{
    const names=[...Object.values(entity.labels||{}),...Object.values(entity.aliases||{}).flat()].map(n=>nameKey(n.value));
    if(!names.includes(nameKey(input.city)))return false;
    return claimValues(entity,'P625').some(p=>p && p.globe==='http://www.wikidata.org/entity/Q2' && Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&distanceKm(cityPoint(input),{lat:p.latitude,lng:p.longitude})<20);
  });
  if(matches.length!==1)return null;
  const entity=matches[0],validFile=name=>typeof name==='string'&&!/[|{}\[\]<>]/.test(name)&&bitmap(name);
  const file=claimValues(entity,'P18').find(validFile),aerial=claimValues(entity,'P8592').find(validFile);
  const article=entity.sitelinks?.enwiki?.title;
  return file||aerial?{title:input.city,pageimage:file||null,aerialImage:aerial||null,identityId:entity.id,identityUrl:`https://www.wikidata.org/wiki/${entity.id}`,wikipediaTitle:typeof article==='string'&&article.length<=250&&!/[|{}\[\]<>]/.test(article)?article:null}:null;
}


// An alternate article is allowed only through the already-verified city's
// authoritative sitelink, with the reciprocal identity and nearby coordinates.
export function selectLinkedCityArticle(pages, identity, input) {
  if(!/^Q\d+$/.test(identity?.identityId||'')||!identity.wikipediaTitle)return null;
  return pages.find(page=>{
    const p=point(page);
    return page.title===identity.wikipediaTitle && page.pageprops?.wikibase_item===identity.identityId &&
      p && p.globe==='earth' && Number.isInteger(page.pageid) && page.pageid>0 && distanceKm(cityPoint(input),{lat:p.lat,lng:p.lon})<20 && bitmap(page.pageimage);
  })||null;
}

export function createPlaceImageService({ fetcher = fetch, clock = Date.now } = {}) {
  const cache = new Map(), pending = new Map(), identities = new Map();
  const requestsUsed = new WeakMap();
  const remaining = signal => 7-(requestsUsed.get(signal)||0);
  async function request(host, params, signal) {
    if(remaining(signal)<=0)throw new Error('Image request limit reached');
    requestsUsed.set(signal,(requestsUsed.get(signal)||0)+1);
    const url = new URL(`https://${host}/w/api.php`);
    url.search = new URLSearchParams({ ...params, format:'json', maxlag:'5' });
    const response = await fetcher(url, {signal, headers:{'User-Agent':UA}});
    if (!response.ok) throw new Error('Image source unavailable');
    const text = await response.text();
    if (text.length > 6000000) throw new Error('Image response too large');
    const body = JSON.parse(text);
    if (body.error) throw new Error('Image source unavailable');
    return body;
  }
  async function query(host,params,signal) {
    const body=await request(host,params,signal),pages=body.query?.pages;
    // Empty generator results may omit query; exact file/title lookups may not.
    if(!pages && params.generator && 'batchcomplete' in body)return [];
    if(!pages || typeof pages!=='object' || Array.isArray(pages))throw new Error('Image response incomplete');
    return Object.values(pages);
  }
  async function identity(input,signal) {
    const cached=identities.get(input.geonames);
    let entities=cached&&clock()-cached.at<86400000?cached.entities:null;
    if(!entities){
      const found=await request('www.wikidata.org',{action:'query',list:'search',srsearch:`haswbstatement:P1566=${input.geonames}`,srnamespace:'0',srlimit:'3',srprop:''},signal);
      if(!Array.isArray(found.query?.search))throw new Error('Image identity response incomplete');
      const ids=found.query.search.map(row=>row.title).filter(id=>/^Q\d+$/.test(id));
      // More than two candidates is ambiguous; don't truncate into a false match.
      if(ids.length>2)return null;
      // Keep native labels/aliases for exact-name checks. Filtering to a short
      // country-language table silently excluded valid non-Latin city names.
      // Entity count, response size, deadline and request bounds stay unchanged.
      if(ids.length){
        const body=await request('www.wikidata.org',{action:'wbgetentities',ids:ids.join('|'),props:'claims|labels|aliases|sitelinks',sitefilter:'enwiki'},signal);
        if(!body.entities||Array.isArray(body.entities)||ids.some(id=>!body.entities[id]))throw new Error('Image identity response incomplete');
        entities=Object.values(body.entities);
      }else entities=[];
      identities.set(input.geonames,{entities,at:clock()});
      while(identities.size>24)identities.delete(identities.keys().next().value);
    }
    return selectWikidataCity(entities,input);
  }
  async function load(input, signal) {
    const languages = [...new Set(['en', LANGUAGES[input.country]].filter(Boolean))];
    const candidates = [], cityPages = [];
    let partial = false, identityAttempted = false;
    for (const language of languages) {
      try {
        const pages = await query(`${language}.wikipedia.org`, {action:'query',generator:'geosearch',ggscoord:`${input.lat}|${input.lng}`,ggsradius:input.radius,ggslimit:'50',prop:'coordinates|pageimages|pageprops',piprop:'name',colimit:'max'}, signal);
        candidates.push(...pages.filter(p => bitmap(p.pageimage)).map(p => ({...p,language})));
      } catch { partial = true; }
    }
    let city=input.cover?selectCityArticle(candidates,input):null;
    if(input.cover&&!city)for(const language of languages) {
      try {
        const pages=await query(`${language}.wikipedia.org`,{action:'query',generator:'search',gsrsearch:input.city,gsrnamespace:'0',gsrlimit:'5',prop:'coordinates|pageimages|pageprops',piprop:'name',colimit:'max'},signal);
        cityPages.push(...pages.map(page=>({...page,language})));
        city=selectCityArticle(cityPages,input);if(city)break;
      }catch{partial=true;}
    }
    if(input.cover&&!city&&input.geonames){
      identityAttempted=true;
      try{city=await identity(input,signal);}catch{partial=true;}
    }
    // Reserve two exact-file slots when a failed article photo may need the
    // verified entity's primary image and explicit aerial view (P8592).
    const lateIdentity=!!(input.cover&&input.geonames&&city&&!city.identityId);
    const files = [...new Set([city?.pageimage,city?.aerialImage,...candidates.map(p=>p.pageimage)].filter(Boolean))].slice(0,lateIdentity?48:city?.wikipediaTitle?49:50);
    let photos = new Map();
    if (files.length) {
      try {
        const pages = await query('commons.wikimedia.org', {action:'query',titles:files.map(f=>`File:${f}`).join('|'),prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'640'},signal);
        const key = title => title.replace(/^File:/,'').replaceAll('_',' ');
        photos = new Map(pages.map(p => [key(p.title), normalizePhoto(p)]));
      } catch { partial = true; }
    }
    const photoFor = page => photos.get(page?.pageimage?.replaceAll('_',' ')) || null;
    const places = candidates.flatMap(page => {
      const photo = photoFor(page), p = point(page);
      if (!photo || !p || distanceKm(input,{lat:p.lat,lng:p.lon}) > input.radius/1000) return [];
      return [{name:page.title,lat:p.lat,lng:p.lon,photo,articleUrl:`https://${page.language}.wikipedia.org/?curid=${page.pageid}`}];
    });
    const coverFor = page => page && photoFor(page) ? {...photoFor(page),city:input.city,articleUrl:page.identityUrl||`https://${page.language||"en"}.wikipedia.org/?curid=${page.pageid}`} : null;
    let cover = coverFor(city);
    // A correctly named article can point to a missing or unusable file. The
    // same strict GeoNames/name/Earth-coordinate gate still applies here.
    if(!cover && lateIdentity && remaining(signal)>=3){
      identityAttempted=true;
      try{
        const verified=await identity(input,signal);
        if(verified){
          const key=file=>file.replaceAll('_',' ');
          const extra=[...new Set([verified.pageimage,verified.aerialImage].filter(Boolean))].filter(file=>!files.some(prior=>key(prior)===key(file))).slice(0,50-files.length);
          if(extra.length && remaining(signal)>=1){
            files.push(...extra);
            const pages=await query('commons.wikimedia.org',{action:'query',titles:extra.map(file=>`File:${file}`).join('|'),prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'640'},signal);
            if(!extra.every(file=>pages.some(page=>typeof page.title==='string'&&key(page.title.replace(/^File:/,''))===key(file))))throw new Error('City photo response incomplete');
            for(const page of pages)photos.set(key(page.title.replace(/^File:/,'')),normalizePhoto(page));
          }
          city=verified;cover=coverFor(city);
        }
      }catch{partial=true;}
    }

    // A verified P18 image can have an unsupported license while its own city's
    // article has an accepted alternative. Only try it after that primary fails.
    if(!cover && city?.wikipediaTitle){
      try{
        const seen=[...candidates,...cityPages].filter(page=>page.language==='en'&&page.title===city.wikipediaTitle);
        let linked=selectLinkedCityArticle(seen,city,input);
        if(!seen.length && remaining(signal)>=2){
          const body=await request('en.wikipedia.org',{action:'query',titles:city.wikipediaTitle,prop:'coordinates|pageimages|pageprops',piprop:'name',colimit:'max'},signal);
          if(!body.query?.pages||typeof body.query.pages!=='object'||Array.isArray(body.query.pages)||!Object.keys(body.query.pages).length)throw new Error('City article response incomplete');
          linked=selectLinkedCityArticle(Object.values(body.query.pages),city,input);
        }
        const file=linked?.pageimage?.replaceAll('_',' ');
        if(file && !files.some(name=>name.replaceAll('_',' ')===file) && files.length<50 && remaining(signal)>=1){
          const body=await request('commons.wikimedia.org',{action:'query',titles:`File:${linked.pageimage}`,prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'640'},signal);
          if(!body.query?.pages||typeof body.query.pages!=='object'||Array.isArray(body.query.pages)||!Object.keys(body.query.pages).length)throw new Error('City photo response incomplete');
          const page=Object.values(body.query.pages).find(page=>page.title?.replace(/^File:/,'').replaceAll('_',' ')===file);
          const photo=page&&normalizePhoto(page);
          if(photo)cover={...photo,city:input.city,articleUrl:`https://en.wikipedia.org/?curid=${linked.pageid}`};
        }else if(file && photoFor(linked))cover={...photoFor(linked),city:input.city,articleUrl:`https://en.wikipedia.org/?curid=${linked.pageid}`};
      }catch{partial=true;}
    }
    // Keep every existing primary/reciprocal-article success ahead of an
    // aerial fallback. P8592 depicts this exact verified entity, never a map.
    if(!cover && city?.identityId && city.aerialImage)cover=coverFor({...city,pageimage:city.aerialImage});
    return {places,cover,partial,coverChecked:!!input.cover,identityAttempted,fetchedAt:new Date(clock()).toISOString(),source:'Wikipedia / Wikidata / Wikimedia Commons'};
  }
  return async (input, { signal, retryPartial = false } = {}) => {
    const key = JSON.stringify(input), saved = cache.get(key);
    if (saved && !(retryPartial && saved.partial) && clock()-Date.parse(saved.fetchedAt) < (saved.partial?300000:86400000)) return saved;
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= 2) throw new Error('Image source busy');
    const controller = new AbortController(), timer = setTimeout(()=>controller.abort(),22000);
    // Shared jobs run to their bounded deadline; caller cancellation does not
    // break another viewer's coalesced request.
    const task = load(input,controller.signal).then(data=>{cache.set(key,data);while(cache.size>24)cache.delete(cache.keys().next().value);return data;}).finally(()=>{clearTimeout(timer);pending.delete(key);});
    pending.set(key,task);return task;
  };
}
const service = createPlaceImageService();
export async function placeImagesHandler(req,res) {
  res.setHeader('Content-Type','application/json');
  if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');res.end(JSON.stringify({error:'Use GET'}));return;}
  let input,retryPartial=false;
  try {
    const params=new URL(req.url,'http://localhost').searchParams;
    retryPartial=params.get('retry')==='1';
    const area=searchInput(params),city=params.get('city')?.trim(),country=params.get('country') || '',geonames=params.get('geonames') || '';
    if(!city || city.length>100 || /[|{}\[\]<>]/.test(city) || !/^[A-Z]{0,2}$/.test(country) || (geonames&&!/^\d{1,12}$/.test(geonames)))throw Error('Choose a valid city');
    const hasCityPoint=params.has('cityLat')||params.has('cityLng');
    const cityLat=hasCityPoint?Number(params.get('cityLat')):area.lat,cityLng=hasCityPoint?Number(params.get('cityLng')):area.lng;
    if(hasCityPoint&&(!params.get('cityLat')?.trim()||!params.get('cityLng')?.trim()||!Number.isFinite(cityLat)||!Number.isFinite(cityLng)||Math.abs(cityLat)>85||Math.abs(cityLng)>180))throw Error('Choose a valid city center');
    input={...area,cityLat,cityLng,city,country,geonames,cover:params.get('cover')!=='0'};
  } catch {res.statusCode=400;res.end(JSON.stringify({error:'Choose a valid city and area'}));return;}
  try {const data=await service(input,{retryPartial});res.setHeader('Cache-Control',data.partial?(retryPartial?'no-store':'public, max-age=60'):'public, max-age=300, s-maxage=86400');res.end(JSON.stringify(data));}
  catch {res.statusCode=503;res.setHeader('Cache-Control','no-store');res.end(JSON.stringify({error:'Photos are unavailable right now. Your places are still available.'}));}
}
