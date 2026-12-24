import directoryInfo from '../data/city-directory.json' with {type:'json'};
import townInfo from '../data/town-directory.json' with {type:'json'};
export const SMALL_TOWN_DOWNLOAD_MB = (townInfo.gzipBytes / 1000000).toFixed(1);
import { CITY_PACKS } from './packs.js';
import { validatePlace } from '../model.js';
import { validPhoto } from './worldImagery.js';
import { normalizeName, sameVenue } from '../cityBoard.js';
import { albumRowFor } from '../album/album.js';
import { venueGroup } from '../venues.js';
import { distance } from '../recommendations.js';

const CITY_ID = /^(geonames-\d+|list-[\p{L}\d-]+)$/u;
const SAVED_KEY = 'boredone.world-cities.v1';
const MAX_SAVED = 8, MAX_BYTES = 1800000;
// Raised when guides gain something the ones saved before lack.
export const GUIDE_MADE = 2;
export const MAX_GUIDE_PLACES = 3000;
export const MAX_GUIDE_AREAS = 8;
const GUIDE_RADIUS = 3000;
// Keep neighborhood discoveries attached to the selected metro, including
// near the date line. Farther exploration starts by choosing another city.
export function withinCityArea(city, center) {
  return Number.isFinite(center?.lat) && Number.isFinite(center?.lng) && Math.abs(center.lat)<=85 && Math.abs(center.lng)<=180 && distance(city.center,center)<=100;
}
const fold = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
const directories = new Map();
let loadedTowns = null;
export const availableTowns = () => loadedTowns;
const session = new Map();
const radiusFor = city => Math.abs(city.center.lat) >= 65 ? 1500 : GUIDE_RADIUS;

const validRow = row => Array.isArray(row) && /^\d+$/.test(String(row[0])) && typeof row[1] === 'string' && Number.isFinite(row[5]) && Math.abs(row[5]) <= 85 && Number.isFinite(row[6]) && Math.abs(row[6]) <= 180;
export function cityFromRow(row) {
  if (!validRow(row)) return null;
  return { id: `geonames-${row[0]}`, name: row[1], detail: [row[3], row[4]].filter(Boolean).join(', '), center: { lat: row[5], lng: row[6] }, radiusKm: Math.abs(row[5]) >= 65 ? 1.5 : 3, nearby: true };
}

// A city from the index of written lists: [slug, name, region, country, lat,
// lng, count, GeoNames id]. That id is the nearest town on record, so where two
// lists share one (Songdo has Incheon's), or there is none, or it is known to be
// some other town's (own = false), the city goes by its list's slug instead.
const sharedIds = new WeakMap();
export function cityFromList(row, index, own = true) {
  if (!sharedIds.has(index)) {
    const seen = new Set(), shared = new Set();
    for (const { 7: id } of index) if (seen.has(id)) shared.add(id); else seen.add(id);
    sharedIds.set(index, shared);
  }
  const city = cityFromRow([row[7] || '0', row[1], '', row[2], row[3], row[4], row[5]]);
  return own && row[7] && !sharedIds.get(index).has(row[7]) ? city : { ...city, id: `list-${row[0]}` };
}

// USPS Publication 28, Appendix B: https://pe.usps.com/text/pub28/28apb.htm
// These aliases apply only to US regions; CA/MA/GA also retain country/name matches.
const US_STATE_CODES = Object.fromEntries(`Alabama:AL|Alaska:AK|Arizona:AZ|Arkansas:AR|California:CA|Colorado:CO|Connecticut:CT|Delaware:DE|District of Columbia:DC|Florida:FL|Georgia:GA|Hawaii:HI|Idaho:ID|Illinois:IL|Indiana:IN|Iowa:IA|Kansas:KS|Kentucky:KY|Louisiana:LA|Maine:ME|Maryland:MD|Massachusetts:MA|Michigan:MI|Minnesota:MN|Mississippi:MS|Missouri:MO|Montana:MT|Nebraska:NE|Nevada:NV|New Hampshire:NH|New Jersey:NJ|New Mexico:NM|New York:NY|North Carolina:NC|North Dakota:ND|Ohio:OH|Oklahoma:OK|Oregon:OR|Pennsylvania:PA|Rhode Island:RI|South Carolina:SC|South Dakota:SD|Tennessee:TN|Texas:TX|Utah:UT|Vermont:VT|Virginia:VA|Washington:WA|West Virginia:WV|Wisconsin:WI|Wyoming:WY`.split('|').map(pair=>{const [name,code]=pair.split(':');return [name,code.toLowerCase()];}));
// Shared once per country, not duplicated across 172k indexed city rows.
// Common qualifiers only; literal names such as Usa (Japan) and Uk (Russia)
// retain their original text and ranking. CLDR territory aliases: UK→GB, USA→US.
const COUNTRY_QUALIFIERS = { uk: 'GB', usa: 'US' };
const locationToken = term => /^(?:[a-z]\.){1,2}[a-z]\.?$/.test(term) ? term.replaceAll('.', '') : term;
const countryNames=new Map();
let countryDisplayNames;
try { countryDisplayNames=new Intl.DisplayNames(['en'],{type:'region'}); } catch { /* Older runtimes retain country-code search. */ }
// Presentation only: stored detail keeps its ISO suffix for image identity.
// Curated labels can end in a state code (PA), so never reinterpret those.
export function cityLocationLabel(city) {
  // Some countries number their regions; "14, Portugal" says less than "Portugal".
  const detail = (city?.detail || '').replace(/^\d+, /, '');
  if (!CITY_ID.test(city?.id || '')) return detail;
  const parts = detail.split(', '), code = parts.at(-1);
  if (!/^[A-Z]{2}$/.test(code)) return detail;
  try {
    const name = countryDisplayNames?.of(code);
    return name ? [...parts.slice(0,-1), name].join(', ') : detail;
  } catch { return detail; }
}
function indexCountry(code) {
  if(countryNames.has(code))return;
  let name=code;
  try { name=countryDisplayNames?.of(code)||code; } catch { /* Invalid/missing code: retain existing data without guessing. */ }
  countryNames.set(code,fold(name));
}
const directoryIndexes=new WeakMap();
function directoryIndex(rows) {
  if(!directoryIndexes.has(rows)){
    // Normalize once when the lazy directory loads, not for every keystroke.
    directoryIndexes.set(rows,rows.flatMap(row=>{
      if(!cityFromRow(row))return [];
      indexCountry(row[4]);
      return [{row,names:[fold(row[1]),fold(row[2])],haystack:fold([row[1],row[2],row[3],row[4]].join(' '))}];
    }));
  }
  return directoryIndexes.get(rows);
}
// The lists, as rows of the directory: found under their own English names
// (the directory has Köln and Brugge), with the size of the town on record.
const listIndexes=new WeakMap();
// Letters that have no plain letter inside them, as people type them.
const LETTERS={ø:'o',ł:'l',đ:'d',ð:'d',þ:'th',ß:'ss',æ:'ae',œ:'oe',ı:'i'};
const plain=value=>normalizeName(value).replace(/[øłđðþßæœı]/g,letter=>LETTERS[letter]);
function listIndex(index,sources) {
  const known=listIndexes.get(index);
  if(known?.of===sources.length)return known.entries;
  const towns=new Map(index.map(list=>[list[7],null]));
  for(const rows of sources)for(const row of rows)if(towns.get(String(row[0]))===null)towns.set(String(row[0]),row);
  const entries=index.map(list=>{
    const [,name,region,country,lat,lng,,id]=list,town=towns.get(id);
    indexCountry(country);
    // Before any directory is in, a list's town is taken to be its own.
    return {list,town:town&&plain(town[1]),own:town?distance({lat,lng},{lat:town[5],lng:town[6]})<=8:!sources.length,row:[id,name,name,region,country,lat,lng,town?.[7]||0],
      names:[fold(name).split(/[\s,]+/).join(' '),plain(name)],haystack:fold([name,plain(name),region,country].join(' '))};
  });
  listIndexes.set(index,{of:sources.length,entries,towns:new Map(entries.map(entry=>[entry.list,entry.town]))});
  return entries;
}
// The list that is a city's own, as opening the city would show it: under its
// name, or under the English one (Köln has Cologne's).
function ownList(entry,index) {
  if(entry.list)return entry.list;
  const list=albumRowFor(cityFromRow(entry.row),index),name=plain(entry.row[1]);
  return list&&(plain(list[1])===name||listIndexes.get(index).towns.get(list)===name)?list:null;
}

export function searchCities(rows, query, limit = 12) {
  return searchCityDirectories([rows], query, limit);
}

// index: the written lists, found by their names too. Of the cities with the
// very name typed, those with a list by that name come first, and no city
// comes twice.
export function searchCityDirectories(sources, query, limit = 12, index = null) {
  const terms=fold(query).split(/[\s,]+/).filter(Boolean),text=terms.join(' ');
  if(text.length<2)return [];
  sources=sources.filter(Boolean);
  const indexes=sources.map(directoryIndex);
  const parts=terms.map(term=>{
    // A short location token can match a word prefix or an exact code, never
    // the middle of a different region: “Springfield MO” must not find Vermont.
    const prefix=terms.length>1&&/^[a-z]{2}$/.test(term)?new RegExp(`(^|[^\\p{L}\\p{N}])${term}`,'u'):null;
    const location=locationToken(term);
    const alias=terms.length>1?COUNTRY_QUALIFIERS[location]:null;
    const countries=new Set([...countryNames].filter(([code,name])=>fold(code)===location||code===alias||(!prefix&&name.includes(term))).map(([code])=>code));
    return {term,location,prefix,countries,alias,start:new RegExp(`(^|[^\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}`,'u')};
  });
  // Found at the start of a word, not only in the middle of one (Scierie for "erie").
  const begins=(entry,part)=>part.start.test(entry.haystack)||part.start.test(countryNames.get(entry.row[4])||'')||
    fold(entry.row[4])===part.location||entry.row[4]===part.alias||(entry.row[4]==='US'&&US_STATE_CODES[entry.row[3]]===part.location);
  const locationMatch=(entry,part,region)=>part.countries.has(entry.row[4])||
    (entry.row[4]==='US'&&US_STATE_CODES[entry.row[3]]===part.location)||
    (part.prefix?part.prefix.test(region):region.includes(part.term));
  const matches=[],seen=new Set(),typed=plain(query);
  // Reuse each source index; never copy and re-index a merged 172k-row array.
  for(const entries of index?[...indexes,listIndex(index,sources)]:indexes)for(const entry of entries){
    if(!parts.every(part=>(part.prefix?part.prefix.test(entry.haystack):entry.haystack.includes(part.term))||
      part.countries.has(entry.row[4])||(entry.row[4]==='US'&&US_STATE_CODES[entry.row[3]]===part.location)))continue;
    if(!entry.list){
      if(seen.has(String(entry.row[0])))continue;
      seen.add(String(entry.row[0]));
    }
    const qualifiedExact=entry.names.some(name=>name&&text.startsWith(name+' ')&&parts.slice(name.split(/\s+/).length).every(part=>locationMatch(entry,part,fold(entry.row[3]))));
    const exactLocation=countryNames.get(entry.row[4])===text||fold(entry.row[3])===text;
    const rank=entry.names.includes(text)||(entry.list&&entry.names.includes(typed))?0:qualifiedExact?1:exactLocation?2:entry.names.some(name=>name.startsWith(text))?3:parts.every(part=>begins(entry,part))?4:5;
    matches.push({...entry,rank:index&&rank<2&&normalizeName(ownList(entry,index)?.[1])===normalizeName(entry.row[1])?rank-0.5:rank});
  }
  // With no directory in yet there are no populations: a name that starts so
  // comes first (New York before Buffalo, New York), then the longer list.
  const named=({names})=>names.some(name=>name.startsWith(text));
  matches.sort((a,b)=>a.rank-b.rank||(b.row[7]||0)-(a.row[7]||0)||named(b)-named(a)||(b.list?.[6]||0)-(a.list?.[6]||0));
  const middling=matches.findIndex(match=>match.rank===5);
  if(middling>0)matches.length=middling;
  if(!index)return matches.slice(0,limit).map(({row})=>preferredCity(row));
  const cities=[],taken=new Set();
  for(const entry of matches){
    if(cities.length>=limit)break;
    // A city is its list, or the town on record when it has none.
    const list=ownList(entry,index)?.[0],city=preferredCity(entry.row,entry.list&&cityFromList(entry.list,index,entry.own));
    if(taken.has(city.id)||taken.has(list))continue;
    taken.add(city.id);if(list)taken.add(list);
    cities.push(city);
  }
  return cities;
}

// What people type for a few big cities that no directory name begins with.
export const CITY_ALIASES={nyc:'New York City',la:'Los Angeles',sf:'San Francisco',dc:'Washington, D.C.',philly:'Philadelphia',vegas:'Las Vegas',nola:'New Orleans',rio:'Rio de Janeiro',cdmx:'Mexico City',
  bombay:'Mumbai',calcutta:'Kolkata',madras:'Chennai',bangalore:'Bengaluru',saigon:'Ho Chi Minh City',peking:'Beijing',rangoon:'Yangon',kiev:'Kyiv',
  roma:'Rome',firenze:'Florence',venezia:'Venice',napoli:'Naples',wien:'Vienna',praha:'Prague',lisboa:'Lisbon'};
// What the city panel shows for what you typed.
export function findCities(sources, index, query, limit = 12) {
  const alias=CITY_ALIASES[fold(query)],[city]=alias?searchCityDirectories(sources,alias,1,index):[],cities=searchCityDirectories(sources,query,limit,index);
  return city?[city,...cities.filter(({id})=>id!==city.id)].slice(0,limit):cities;
}

// Whether two names are at most k letters apart: one more, one less, another in
// its place, or two the wrong way round.
function within(a,b,k) {
  if(Math.abs(a.length-b.length)>k)return false;
  let i=0;while(i<a.length&&a[i]===b[i])i++;
  a=a.slice(i);b=b.slice(i);
  if(!a||!b)return true;
  if(!k)return false;
  return within(a.slice(1),b.slice(1),k-1)||within(a.slice(1),b,k-1)||within(a,b.slice(1),k-1)||(a[0]===b[1]&&a[1]===b[0]&&within(a.slice(2),b.slice(2),k-1));
}
// "Did you mean": cities a letter away from what was typed, two for a name of 8
// letters or more; those with a written list first, then the bigger.
export function closeCities(sources, index, query, limit = 3) {
  const typed=plain(query.split(',')[0]);
  if(typed.length<4)return [];
  sources=sources.filter(Boolean);
  const matches=[];
  for(const entries of [...sources.map(directoryIndex),...index?[listIndex(index,sources)]:[]])for(const entry of entries)
    if(entry.names.some(name=>name.length>3&&within(typed,name,Math.max(typed.length,name.length)>=8?2:1)))matches.push(entry);
  const listed=new Map(matches.map(entry=>[entry,index?ownList(entry,index):null])),cities=[],taken=new Set();
  for(const entry of matches.sort((a,b)=>!listed.get(a)-!listed.get(b)||(b.row[7]||0)-(a.row[7]||0)||(b.list?.[6]||0)-(a.list?.[6]||0))){
    const list=listed.get(entry)?.[0],city=preferredCity(entry.row,entry.list&&cityFromList(entry.list,index,entry.own));
    if(taken.has(city.id)||taken.has(list))continue;
    taken.add(city.id);if(list)taken.add(list);
    if(cities.push(city)===limit)break;
  }
  return cities;
}

function preferredCity(row,city=cityFromRow(row)) {
  const curated=CITY_PACKS.find(pack=>fold(pack.name)===fold(city.name)&&Math.abs(pack.center.lat-city.center.lat)<0.1&&Math.abs(pack.center.lng-city.center.lng)<0.1);
  return curated?{...city,...curated,nearby:false}:city;
}

// One reservoir candidate per country code, then three country codes at random.
// Population is a size floor, never a quality score. This uses only the base
// directory already in memory and never fetches guides or optional towns.
export function surpriseCities(rows, excludedIds = [], random = Math.random) {
  const excluded = new Set(excludedIds);
  const excludedPacks = CITY_PACKS.filter(pack => excluded.has(pack.id));
  const countries = new Map();
  for (const row of rows || []) {
    if (!validRow(row) || !row[1].trim() || !/^[A-Z]{2}$/.test(row[4]) || !Number.isFinite(row[7]) || row[7] < 25000 || excluded.has(`geonames-${row[0]}`)) continue;
    if (excludedPacks.some(pack => fold(pack.name) === fold(row[1]) && Math.abs(pack.center.lat-row[5]) < 0.1 && Math.abs(pack.center.lng-row[6]) < 0.1)) continue;
    const entry = countries.get(row[4]);
    if (!entry) countries.set(row[4], { row, count: 1 });
    else if (random() < 1 / ++entry.count) entry.row = row;
  }
  const chosen = [];
  let count = 0;
  for (const { row } of countries.values()) {
    count++;
    if (chosen.length < 3) chosen.push(row);
    else {
      const index = Math.floor(random() * count);
      if (index < 3) chosen[index] = row;
    }
  }
  return chosen.map(row => preferredCity(row));
}

// Six nearest directory locations outside the home guide. Keep only six rows,
// not a second world index; no fetch or promise that a town has outing coverage.
export function nearbyCities(sources, center) {
  if(!Number.isFinite(center?.lat)||Math.abs(center.lat)>85||!Number.isFinite(center?.lng)||Math.abs(center.lng)>180)return [];
  const closest=[];
  for(const rows of sources)if(rows)for(const row of rows){
    // Conservative latitude rejection avoids trig/allocation for distant rows.
    if(Math.abs(row?.[5]-center.lat)>50/110||!validRow(row))continue;
    const km=distance(center,{lat:row[5],lng:row[6]});
    if(km<5||km>50||closest.some(item=>String(item.row[0])===String(row[0])))continue;
    const at=closest.findIndex(item=>km<item.km||(km===item.km&&String(row[0])<String(item.row[0])));
    if(at<0){if(closest.length<6)closest.push({row,km});}
    else {closest.splice(at,0,{row,km});if(closest.length>6)closest.pop();}
  }
  return closest.map(({row,km})=>({city:preferredCity(row),distanceKm:km}));
}

function loadCityDirectory(path, info) {
  if (!directories.has(path)) {
    const pending = fetch(`${path}?v=${info.sha256}`, { signal: AbortSignal.timeout(30000) }).then(async response => {
      if (!response.ok) throw new Error('City search is unavailable. Try again when connected.');
      const data = await response.json();
      if (!Array.isArray(data) || !data.length || !data.every(cityFromRow)) throw new Error('City search is unavailable.');
      directoryIndex(data);
      return data;
    });
    directories.set(path, pending);
    pending.catch(() => { if (directories.get(path) === pending) directories.delete(path); });
  }
  return directories.get(path);
}
export const loadDirectory = () => loadCityDirectory('/cities.json', directoryInfo);
export function loadTowns() {
  return loadCityDirectory('/towns.json', townInfo).then(rows => { loadedTowns = rows; return rows; });
}

export function validCity(city) {
  return city && CITY_ID.test(city.id) && typeof city.name === 'string' && city.name.length <= 180 && typeof city.detail === 'string' && city.detail.length <= 200 && Number.isFinite(city.center?.lat) && Math.abs(city.center.lat) <= 85 && Number.isFinite(city.center?.lng) && Math.abs(city.center.lng) <= 180;
}

export function validateGuide(guide) {
  if (!validCity(guide) || !Array.isArray(guide.places) || guide.places.length > MAX_GUIDE_PLACES || !Number.isFinite(Date.parse(guide.builtAt)) || typeof guide.release !== 'string') return null;
  try {
    const places = guide.places.map(place => ({...validatePlace(place), ...(typeof place.alias === 'string' && place.alias && {alias:place.alias.slice(0,180)}), ...(validPhoto(place.remotePhoto) && {remotePhoto:validPhoto(place.remotePhoto)})})).filter(place => Number.isFinite(place.lat) && venueGroup(place.category));
    if (places.length !== guide.places.length || new Set(places.map(p => p.id)).size !== places.length) return null;
    const area = {center:guide.center,radius:radiusFor(guide),fetchedAt:guide.builtAt};
    const areas = (Array.isArray(guide.areas) ? guide.areas : [area]).slice(0,MAX_GUIDE_AREAS).filter(a=>Number.isFinite(a.center?.lat)&&Math.abs(a.center.lat)<=85&&Number.isFinite(a.center?.lng)&&Math.abs(a.center.lng)<=180&&[1500,3000].includes(a.radius)&&Number.isFinite(Date.parse(a.fetchedAt)));
    return { ...guide, areas:areas.length?areas:[area], cityPhoto:guide.coverChecked?validPhoto(guide.cityPhoto):null, slug: guide.id, shortName: guide.name, city: guide.name, places, nearby: true, radiusKm: radiusFor(guide) / 1000 };
  } catch { return null; }
}

// Kept without what is empty or can be told from the rest: a third smaller.
const MAPPED = 'OpenMapTiles / OpenStreetMap', mapLink = ({lat,lng}) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;
const packed = guide => ({...guide, places:guide.places.map(place => {
  const known = place.source === MAPPED && place.sourceUrl === mapLink(place);
  return Object.fromEntries(Object.entries(place).filter(([name,value]) => value !== '' && !(known && (name === 'source' || name === 'sourceUrl'))));
})});
const unpacked = guide => Array.isArray(guide?.places) ? {...guide, places:guide.places.map(place => place?.source || !place?.id?.startsWith?.('ofm-') ? place : {source:MAPPED, sourceUrl:mapLink(place), ...place})} : guide;

export function readGuides(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(SAVED_KEY);
    if (!raw || raw.length > MAX_BYTES) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data.slice(0, MAX_SAVED).map(guide => validateGuide(unpacked(guide))).filter(Boolean) : [];
  } catch { return []; }
}

// Persistence describes this exact version, not merely a matching city ID.
// The flag is session bookkeeping and never belongs in the stored payload.
function guidePayload({persisted: _persisted, ...guide}) { return guide; }
function reconcilePersistence(disk) {
  const versions=new Map(disk.map(guide=>[guide.id,JSON.stringify(guidePayload(guide))]));
  for(const guide of session.values())guide.persisted=versions.get(guide.id)===JSON.stringify(guidePayload(guide));
}
export function rememberGuide(guide, storage = globalThis.localStorage) {
  const checked = validateGuide(guide);
  if (!checked) throw new Error('The downloaded places could not be read. Try again.');
  const valid=guidePayload(checked);
  let disk=readGuides(storage);
  session.delete(valid.id);
  session.set(valid.id, { ...valid, persisted: false });
  while (session.size > MAX_SAVED) session.delete(session.keys().next().value);
  const saved=[valid,...disk.filter(item=>item.id!==valid.id).map(guidePayload)].slice(0,MAX_SAVED);
  while(saved.length>1 && JSON.stringify(saved.map(packed)).length>MAX_BYTES)saved.pop();
  try {
    const payload=JSON.stringify(saved.map(packed));
    if(storage && payload.length<=MAX_BYTES){
      storage.setItem(SAVED_KEY,payload);
      disk=saved;
    }
  } catch { /* A failed atomic write leaves all prior disk versions intact. */ }
  reconcilePersistence(disk);
  return session.get(valid.id).persisted;
}

export function savedGuide(id) {
  if (session.has(id)) return session.get(id);
  const stored = readGuides().find(item => item.id === id);
  return stored ? { ...stored, persisted: true } : null;
}
export function savedCities() {
  return [...new Map([...readGuides().map(guide=>({...guide,persisted:true})), ...session.values()].map(guide => [guide.id, guide])).values()].map(({ places, ...city }) => city);
}

// Picker-only state: retain recent destinations without promising an evicted guide.
// Callers pass a cache snapshot taken after loads/writes, never reparse it per render.
export function withGuideAvailability(recent, cached) {
  const available=new Map(cached.map(city=>[city.id,city]));
  return recent.map(city=>{
    const guide=available.get(city.id);
    return {...city, guideAvailability:guide ? guide.persisted===false ? 'session' : 'downloaded' : 'missing'};
  });
}

export async function downloadCity(city, { signal, fetcher = fetch, center = city.center } = {}) {
  if (!validCity(city)) throw new Error('Choose a city from the search results.');
  const params = new URLSearchParams({ lat: center.lat, lng: center.lng, radius: radiusFor({center}), category: 'all' });
  const response = await fetcher(`/api/offline-area?${params}`, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(26000)]) : AbortSignal.timeout(26000) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Places could not be downloaded. Try again.');
  const guide = validateGuide({ ...city, slug: city.id, shortName: city.name, city: city.name, nearby: true, radiusKm: GUIDE_RADIUS / 1000,
    center: city.center, areas:[{center:result.center,radius:result.radius||radiusFor({center}),fetchedAt:result.fetchedAt}], release: `openfreemap-${result.datasetVersion}`, builtAt: result.fetchedAt,
    sourceUpdatedAt: result.sourceUpdatedAt, source: result.attribution, imagesAt:null, made:GUIDE_MADE,
    licences: ['Places: OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright)', 'Map places: OpenFreeMap / OpenMapTiles (https://openfreemap.org/)', 'Cities: GeoNames, CC BY 4.0 (https://www.geonames.org/)'],
    places: result.places });
  if (!guide) throw new Error('The downloaded places could not be read. Try again.');
  return guide;
}


// Append a user-requested area without changing city identity or the map's
// original home center. Existing ids and photos win conservative duplicates.
// A guide saved before GUIDE_MADE, with all its areas downloaded again: what it
// alone has stays, and so do its photos.
export function renewGuide(old, areas) {
  const fresh=areas.reduce(mergeArea), byId=new Map(old.places.map(p=>[p.id,p]));
  const places=fresh.places.map(place=>{
    const photo=!place.remotePhoto&&(byId.get(place.id)||sameVenue(place,old.places))?.remotePhoto;
    return photo?{...place,remotePhoto:photo}:place;
  });
  const {builtAt,release,sourceUpdatedAt}=fresh;
  return {...mergeArea({...old,...fresh,places,cityPhoto:old.cityPhoto,coverChecked:old.coverChecked},old),builtAt,release,sourceUpdatedAt,imagesAt:null};
}
export function mergeArea(guide, addition) {
  if(guide.id!==addition.id)throw Error('This area belongs to another city.');
  const places=[...guide.places], ids=new Set(places.map(p=>p.id));
  for(const place of addition.places) {
    if(ids.has(place.id) || sameVenue(place,places))continue;
    if(places.length>=MAX_GUIDE_PLACES)break;
    places.push(place);ids.add(place.id);
  }
  const areas=[...guide.areas||[],...addition.areas||[]];
  const unique=new Map(areas.map(a=>[`${a.center.lat.toFixed(2)},${a.center.lng.toFixed(2)}:${a.radius}`,a]));
  return validateGuide({...guide,places,areas:[...unique.values()].slice(-MAX_GUIDE_AREAS),builtAt:addition.builtAt,
    release:addition.release,sourceUpdatedAt:addition.sourceUpdatedAt});
}
