import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cityFromRow, searchCities, searchCityDirectories, nearbyCities, surpriseCities, cityLocationLabel, loadDirectory, loadTowns, availableTowns, validateGuide, readGuides, rememberGuide, savedGuide, savedCities, downloadCity, renewGuide, GUIDE_MADE } from '../src/city/worldCities.js';
import { cityFromPack } from '../src/city/cityPlaces.js';
const rows = JSON.parse(readFileSync(new URL('../public/cities.json', import.meta.url)));
const city = searchCities(rows, 'Lisbon')[0];
const place = { id: 'ofm-1', name: 'Real response fixture', lat: 38.72, lng: -9.15, category: 'cafe', address: '', website: '', source: 'OpenMapTiles / OpenStreetMap', sourceUrl: 'https://www.openstreetmap.org/', hours: '', fee: '', access: '' };
const guide = { ...city, slug: city.id, city: city.name, shortName: city.name, release: 'test-dataset', builtAt: '2026-11-14T12:00:00Z', places: [place] };
const storage = () => { const values = new Map(); return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }; };

test('city search handles accents, original scripts, ambiguous regions and existing packs', () => {
  assert.equal(searchCities(rows, 'sao paulo')[0].name, 'São Paulo');
  assert.equal(searchCities(rows, 'London Ontario')[0].detail, 'Ontario, CA');
  assert.equal(searchCities(rows, 'Pittsburgh')[0].id, 'pittsburgh');
  assert.equal(searchCities(rows, 'Columbus Ohio')[0].id, 'columbus');
  assert.deepEqual(searchCities(rows, 'x'), []);
  assert.deepEqual(searchCities(rows, 'not-a-real-city-zzzz'), []);
  assert.ok(searchCities(rows, 'Tokyo').length <= 12);
  assert.equal(searchCities([['1', '東京', 'Tokyo', 'Tokyo', 'JP', 35.68, 139.69, 100]], '東京')[0].id, 'geonames-1');
  assert.equal(cityFromRow(['bad']), null);
});

test('saved guides are bounded, validated and never change journal keys', () => {
  const store = storage();
  store.setItem('boredone.journal', 'untouched');
  for (let i = 1; i <= 12; i++) rememberGuide({ ...guide, id: `geonames-${i}`, slug: `geonames-${i}` }, store);
  assert.equal(readGuides(store).length, 8);
  assert.equal(readGuides(store)[0].id, 'geonames-12');
  assert.equal(store.getItem('boredone.journal'), 'untouched');
  store.setItem('boredone.world-cities.v1', 'broken');
  assert.deepEqual(readGuides(store), []);
  assert.equal(validateGuide({ ...guide, places: [{ ...place, lat: NaN }] }), null);
  assert.equal(validateGuide({ ...guide, places: [place, place] }), null);
  assert.equal(rememberGuide(guide, { getItem() { throw Error('blocked'); }, setItem() { throw Error('quota'); } }), false);
  assert.equal(savedGuide(guide.id).persisted, false, 'session-only warning survives reselect');
});

test('downloaded cities preserve stable board identity and use one bounded area request', async () => {
  let requests = 0;
  const result = await downloadCity(city, { fetcher: async (url, options) => {
    requests++;
    const query = new URL(url, 'https://example.test').searchParams;
    assert.equal(query.get('radius'), '3000');
    assert.equal(query.get('category'), 'all');
    assert.ok(options.signal);
    return Response.json({ places: [place], center: { lat: 38.73, lng: -9.15 }, fetchedAt: guide.builtAt, datasetVersion: '20261101', sourceUpdatedAt: '2026-11-01T00:00:00Z', attribution: 'OpenStreetMap' });
  } });
  assert.equal(requests, 1);
  assert.equal(result.id, city.id);
  assert.equal(result.nearby, true);
  const { board, places } = cityFromPack(result);
  assert.equal(board.cityId, city.id);
  assert.equal(board.total, 1);
  assert.equal(places[0].id, place.id);
  const dock = { ...place, id: 'ofm-dock', name: 'Estação 12', category: 'bicycle_rental' };
  assert.deepEqual((await downloadCity(city, { fetcher: async () => Response.json({ places: [place, dock], center: city.center, fetchedAt: guide.builtAt, datasetVersion: '20261101' }) })).places.map(p => p.id), [place.id], 'docks take no room');
  await assert.rejects(downloadCity(city, { fetcher: async () => Response.json({ error: 'Provider unavailable' }, { status: 503 }) }), /Provider unavailable/);
});

function expanded(id) {
  const places=Array.from({length:1200},(_,i)=>({...place,id:`ofm-${id}-${i}`,name:`Neighborhood cafe ${i}`,address:`${i} Example Avenue, Lisbon`,
    sourceUrl:`https://www.openstreetmap.org/?mlat=38.72&mlon=-9.15#map=18/38.72/-9.15`,
    remotePhoto:{url:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Neighborhood_cafe_exterior.jpg',sourceUrl:'https://commons.wikimedia.org/wiki/File:Neighborhood_cafe_exterior.jpg',author:'Fixture photographer',license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',title:'Neighborhood cafe exterior.jpg'}}));
  return {...guide,id:`geonames-${id}`,places};
}

test('byte-cap eviction marks expanded session guides truthfully without changing outing snapshots',()=>{
 const store=storage(),guides=[801,802,803,804].map(expanded);
 const snapshot=JSON.stringify({id:'saved-outing',place:guides[0].places[0]});store.setItem('boredone.journal',snapshot);
 for(const g of guides)assert.equal(rememberGuide(g,store),true);
 const disk=readGuides(store),ids=new Set(disk.map(g=>g.id));
 assert.ok(disk.length<guides.length,'realistic1200-place photo guides trigger the byte cap before eight cities');
 for(const g of guides){
  assert.equal(savedGuide(g.id).persisted,ids.has(g.id),g.id);
  assert.equal(savedCities().find(c=>c.id===g.id).persisted,ids.has(g.id),g.id+' picker descriptor');
 }
 assert.equal(store.getItem('boredone.journal'),snapshot);
});

test('failed newer guide writes keep old disk data and cannot become saved merely by matching ID',()=>{
 const store=storage(),original={...guide,id:'geonames-901'};
 assert.equal(rememberGuide(original,store),true);const before=store.getItem('boredone.world-cities.v1');
 const newer={...original,builtAt:'2026-11-15T12:00:00Z',places:[{...place,name:'Updated cafe fixture'}]};
 const blocked={getItem:store.getItem,setItem(){throw Error('quota');}};
 assert.equal(rememberGuide(newer,blocked),false);assert.equal(store.getItem('boredone.world-cities.v1'),before);
 assert.equal(savedGuide(original.id).places[0].name,'Updated cafe fixture');assert.equal(savedGuide(original.id).persisted,false);
 assert.equal(rememberGuide({...guide,id:'geonames-902'},store),true);
 assert.ok(readGuides(store).some(g=>g.id===original.id));
 assert.equal(savedGuide(original.id).persisted,false,'retained older disk version does not save newer session version');
 assert.equal(savedCities().find(g=>g.id===original.id).persisted,false);
 const retained=store.getItem('boredone.world-cities.v1');
 assert.equal(rememberGuide({...guide,id:'geonames-903'},blocked),false);
 assert.equal(savedGuide('geonames-902').persisted,true,'a failed write does not unsave an unchanged retained version');
 assert.equal(store.getItem('boredone.world-cities.v1'),retained);
 assert.ok(JSON.parse(retained).every(g=>!Object.hasOwn(g,'persisted')),'session flags never enter disk payloads');
});

test('expanded town directory matches its version and preserves curated routing',()=>{
 const metadata=JSON.parse(readFileSync(new URL('../src/data/city-directory.json',import.meta.url)));
 const bytes=readFileSync(new URL('../public/cities.json',import.meta.url));
 assert.equal(rows.length,metadata.count);assert.equal(new Set(rows.map(row=>row[0])).size,rows.length);assert.ok(rows.length>70000);assert.equal(metadata.dataset,'cities5000');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),metadata.sha256);
 assert.equal(searchCities(rows,'Canonsburg Pennsylvania')[0].id,'geonames-5183161');
 assert.equal(searchCities(rows,'Bridgeville Pennsylvania')[0].id,'geonames-5181636');
 assert.equal(searchCities(rows,'Pittsburgh')[0].id,'pittsburgh');
 assert.equal(searchCities(rows,'Columbus Ohio')[0].nearby,false);
 assert.ok(searchCities(rows,'San').length<=12);
});


test('optional towns are nonduplicate, versioned, and share ranked search without losing curated guides',()=>{
 const bytes=readFileSync(new URL('../public/towns.json',import.meta.url)),towns=JSON.parse(bytes);
 const info=JSON.parse(readFileSync(new URL('../src/data/town-directory.json',import.meta.url)));
 const base=JSON.parse(readFileSync(new URL('../src/data/city-directory.json',import.meta.url)));
 assert.equal(towns.length,info.count);assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256);assert.equal(info.baseSha256,base.sha256);
 const ids=new Set(rows.map(row=>row[0]));assert.ok(towns.every(row=>cityFromRow(row)&&!ids.has(row[0])));assert.equal(new Set(towns.map(row=>row[0])).size,towns.length);
 assert.deepEqual(searchCities(rows,'McMurray Pennsylvania'),[]);
 assert.equal(searchCities(rows,'McMurray')[0].name,'Fort McMurray','existing namesake makes the optional action useful even when results are present');
 const match=searchCityDirectories([rows,towns],'McMurray Pennsylvania')[0];assert.equal(match.id,'geonames-5200544');assert.equal(match.detail,'Pennsylvania, US');
 assert.equal(searchCityDirectories([rows,towns],'Pittsburgh')[0].id,'pittsburgh');
 assert.equal(searchCityDirectories([rows,towns],'Columbus Ohio')[0].id,'columbus');
 const duplicate=towns.find(row=>row[0]==='5200544');assert.equal(searchCityDirectories([[duplicate],towns],'McMurray').length,1,'old offline default and new supplement cannot duplicate an ID');
 assert.ok(searchCityDirectories([rows,towns],'San').length<=12);
});

test('town loading is explicit, coalesced, validated and retryable without affecting the default',async t=>{
 const calls=[];let fail=true;
 const basic=[['1','City','City','','US',40,-80,6000]],extra=[['2','Town','Town','','US',40,-80,2000]];
 t.mock.method(globalThis,'fetch',async (url,options)=>{assert.ok(options.signal);calls.push(url);return Response.json(url.startsWith('/cities.json')?basic:fail?{error:'bad response'}:extra);});
 assert.equal(availableTowns(),null);assert.deepEqual(await loadDirectory(),basic);assert.equal(calls.length,1);assert.ok(calls[0].startsWith('/cities.json?v='));
 await assert.rejects(loadTowns());assert.equal(availableTowns(),null);fail=false;
 const [a,b]=await Promise.all([loadTowns(),loadTowns()]);assert.equal(a,b);assert.deepEqual(a,extra);assert.equal(calls.length,3);assert.equal(availableTowns(),a);assert.deepEqual(await loadDirectory(),basic);assert.equal(calls.length,3);
});

test('city and full country searches find real namesakes without changing image country codes',()=>{
 for(const [query,id,code] of [['Apia Samoa','4035413','WS'],['Tokyo Japan','1850147','JP'],['Lisbon Portugal','2267057','PT'],['São Paulo Brazil','3448439','BR']]){
  const found=searchCities(rows,query)[0];assert.equal(found?.id,`geonames-${id}`,query);assert.equal(found.detail.split(', ').at(-1),code);
 }
 assert.equal(searchCities(rows,'Pittsburgh United States')[0].id,'pittsburgh');
 assert.equal(searchCities(rows,'Columbus OH US')[0].id,'columbus');
});

test('postal-state qualifiers do not accidentally match inside unrelated region names',()=>{
 const missouri=searchCities(rows,'Springfield MO');assert.equal(missouri[0].detail,'Missouri, US');assert.ok(missouri.every(city=>city.detail!=='Vermont, US'));
 assert.equal(searchCities(rows,'springfield, mo')[0].id,'geonames-4409896');
 assert.equal(searchCities(rows,'Canonsburg PA')[0].id,'geonames-5183161');
 const towns=JSON.parse(readFileSync(new URL('../public/towns.json',import.meta.url)));
 assert.equal(searchCityDirectories([rows,towns],'McMurray, PA, US')[0].id,'geonames-5200544');
 assert.equal(searchCityDirectories([rows,towns],'McMurray')[0].id,'geonames-5200544');
});

test('short qualifiers retain country/state ambiguity and ordinary city word prefixes',()=>{
 const fixture=[
 ['1','Victoria','Victoria','California','US',35,-120,100],
 ['2','Victoria','Victoria','British Columbia','CA',48,-123,200],
 ['3','Cambridge','Cambridge','Massachusetts','US',42,-71,100],
 ['4','Cambridge','Cambridge','Rabat','MA',34,-6,100],
 ['5','Town','Town','Georgia','US',33,-83,100],
 ['6','Town','Town','Tbilisi','GE',42,43,100],
 ['7','東京','Tokyo','Tokyo','JP',35,139,100],
 ['8','San José','San Jose','San José','CR',10,-84,100],
 ];
 assert.deepEqual(searchCities(fixture,'Victoria CA').map(c=>c.id).sort(),['geonames-1','geonames-2']);
 assert.deepEqual(searchCities(fixture,'Cambridge MA').map(c=>c.id).sort(),['geonames-3','geonames-4']);
 assert.deepEqual(searchCities(fixture,'Town Georgia').map(c=>c.id).sort(),['geonames-5','geonames-6']);
 assert.equal(searchCities(fixture,'東京 Japan')[0].id,'geonames-7');
 assert.equal(searchCities(fixture,'San Jo')[0].id,'geonames-8','city-word prefix is not forced to mean Jordan');
 assert.equal(searchCities(fixture,'東京')[0].name,'東京');
});


test('broad exact country and region searches outrank unrelated name prefixes',()=>{
 assert.ok(searchCities(rows,'Portugal').every(city=>city.detail.endsWith(', PT')));
 assert.ok(searchCities(rows,'Pennsylvania').every(city=>city.detail==='Pennsylvania, US'));
 const fixture=[['1','Georgia','Georgia','Vermont','US',44,-72,50],['2','Tbilisi','Tbilisi','Tbilisi','GE',42,43,100],['3','Atlanta','Atlanta','Georgia','US',33,-83,100],['4','Georgia Bay','Georgia Bay','Ontario','CA',45,-80,1000]];
 assert.deepEqual(searchCities(fixture,'Georgia').map(city=>city.id),['geonames-1','geonames-2','geonames-3','geonames-4']);
 assert.equal(searchCities(rows,'Portugalete')[0].name,'Portugalete');
});

test('nearby exploration keeps only six nearest real IDs in the 5–50km ring without fetching',t=>{
 t.mock.method(globalThis,'fetch',()=>{throw Error('Nearby discovery must not fetch');});
 const center={lat:40.27785,lng:-80.08394};
 const found=nearbyCities([rows],center);
 assert.equal(found.length,6);assert.equal(found[0].city.name,'Upper Saint Clair');
 assert.ok(found.some(({city})=>city.id==='geonames-5183161'));assert.ok(found.some(({city})=>city.name==='Bridgeville'));
 assert.ok(found.every((r,i)=>r.distanceKm>=5&&r.distanceKm<=50&&(!i||r.distanceKm>=found[i-1].distanceKm)));
 assert.deepEqual(nearbyCities([rows,rows],center),found,'overlapping cached directories cannot duplicate results');
 const pittsburgh=rows.find(row=>String(row[0])==='5206379');assert.equal(nearbyCities([[pittsburgh]],{lat:40.5,lng:-80})[0].city.id,'pittsburgh','included guide routing is retained');
 assert.deepEqual(nearbyCities([rows],{lat:0,lng:-150}),[]);assert.deepEqual(nearbyCities([rows],{lat:NaN,lng:0}),[]);
});

test('nearby selection handles date-line/high-latitude coordinates and excludes invalid rows',()=>{
 const make=(id,lat,lng)=>[id,id,id,'','',lat,lng,1];
 const fixture=[make('1',0,-179.95),make('2',0,179.99),make('3',0,179.3),make('bad',0,179.9),make('4',NaN,180)];
 assert.deepEqual(nearbyCities([fixture],{lat:0,lng:179.98}).map(r=>r.city.id),['geonames-1']);
 assert.equal(nearbyCities([[make('5',80,1)]],{lat:80,lng:0})[0].city.id,'geonames-5');
 assert.deepEqual(nearbyCities([null,[]],{lat:80,lng:0}),[]);
});


test('common country qualifiers and dotted initialisms find unchanged real city identities',()=>{
 const expected=[['London UK','2643743'],['London U.K.','2643743'],['London G.B.','2643743'],['New York USA','5128581'],['New York U.S.A.','5128581'],['Washington D.C.','4140963'],['Washington D.C','4140963'],['Washington DC','4140963'],['Edinburgh Scotland','2650225'],['Seoul South Korea','1835848'],['Ho Chi Minh City Vietnam','1566083'],['St Petersburg Russia','498817'],['St. Petersburg Russia','498817'],['Springfield MO','4409896'],['Canonsburg PA','5183161']];
 const towns=JSON.parse(readFileSync(new URL('../public/towns.json',import.meta.url)));
 for(const sources of [[rows],[rows,towns]])for(const [query,id] of expected)assert.equal(searchCityDirectories(sources,query)[0]?.id,`geonames-${id}`,query);
 assert.equal(searchCities(rows,'London UK')[0].detail,'England, GB');
 assert.equal(searchCities(rows,'New York USA')[0].detail,'New York, US');
 assert.equal(searchCityDirectories([rows,towns],'McMurray PA U.S.A.')[0].id,'geonames-5200544');
});

test('country aliases are qualifiers, not global city-name rewrites or forced country filters',()=>{
 const towns=JSON.parse(readFileSync(new URL('../public/towns.json',import.meta.url)));
 for(const query of ['Usa','USA','Usa Japan'])assert.equal(searchCityDirectories([rows,towns],query)[0]?.id,'geonames-11611949',query);
 assert.equal(searchCityDirectories([rows,towns],'Uk')[0]?.id,'geonames-1488616');
 const fixture=[['1','Usa','Usa','Oita','JP',33,131,100],['2','Example','Example','California','US',35,-120,100000],['3','New Usa','New Usa','Oita','JP',33,131,100],['4','New','New','California','US',35,-120,200],['5','St. Ives','St. Ives','England','GB',50,-5,100]];
 assert.equal(searchCities(fixture,'Usa')[0].id,'geonames-1');
 assert.deepEqual(searchCities(fixture,'New Usa').map(city=>city.id),['geonames-3','geonames-4'],'literal exact city and country-qualified city both remain available');
 assert.equal(searchCities(fixture,'St. Ives UK')[0].id,'geonames-5');
 assert.equal(searchCities(fixture,'Example U.S.A.X.').length,0,'only two/three-letter initialisms normalize');
});


test('somewhere new samples real country-diverse locations without loading data or changing identities', t => {
  t.mock.method(globalThis, 'fetch', () => { throw Error('Suggestions must not fetch'); });
  let seed = 17;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const first = surpriseCities(rows, ['pittsburgh', 'columbus'], random);
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map(city => city.detail.split(', ').at(-1))).size, 3);
  for (const city of first) {
    const row = rows.find(row => `geonames-${row[0]}` === city.id);
    assert.ok(row && row[7] >= 25000);
    assert.deepEqual(city.center, { lat: row[5], lng: row[6] });
  }
  const next = surpriseCities(rows, first.map(city => city.id), random);
  assert.ok(next.every(city => !first.some(previous => previous.id === city.id)));
  const pittsburgh = rows.find(row => row[0] === '5206379');
  assert.equal(surpriseCities([pittsburgh])[0].id, 'pittsburgh');
  assert.deepEqual(surpriseCities([pittsburgh], ['pittsburgh']), []);
  assert.deepEqual(surpriseCities([pittsburgh], ['geonames-5206379']), []);
});

test('somewhere new handles small and invalid pools with one candidate per country, not population weighting', () => {
  const make = (id, code, population=25000) => [id, id, id, '', code, 40, -80, population];
  const fixture = [make('1','US'), make('2','US',10000000), make('3','JP'), make('4','FR',24999), make('5','GB',NaN), make('6',''), [...make('7','CA').slice(0,5),NaN,-80,25000]];
  assert.deepEqual(surpriseCities(fixture, [], () => .99).map(city=>city.id), ['geonames-1','geonames-3']);
  assert.deepEqual(surpriseCities(fixture, [], () => 0).map(city=>city.id), ['geonames-2','geonames-3']);
  assert.deepEqual(surpriseCities(fixture, ['geonames-1','geonames-2','geonames-3']), []);
  assert.deepEqual(surpriseCities(null), []);
});


test('suggestion country labels are display-only and never reinterpret curated state labels', () => {
  const city = cityFromRow(rows.find(row=>row[0]==='3617448'));
  const before = JSON.stringify(city);
  assert.equal(cityLocationLabel(city), 'Nueva Segovia Department, Nicaragua');
  assert.equal(JSON.stringify(city), before);
  assert.equal(city.detail.split(', ').at(-1), 'NI', 'imagery keeps the exact raw country code');
  assert.equal(cityLocationLabel({id:'pittsburgh',detail:'Pittsburgh, PA'}), 'Pittsburgh, PA');
  assert.equal(cityLocationLabel({id:'geonames-1',detail:'Region, QZ'}), 'Region, QZ');
  assert.equal(cityLocationLabel({id:'geonames-1',detail:'Region, invalid'}), 'Region, invalid');
});

test('recent city choices distinguish eight cached guides, evicted destinations and session-only writes', async () => {
  const module=await import('../src/city/worldCities.js?picker-cache-fixture');
  const original=globalThis.localStorage,store=storage();globalThis.localStorage=store;
  try {
    const recent=[];
    for(const name of ['Lisbon','Tokyo','Paris','Madrid','Berlin','Rome','Nairobi','Accra','Apia']) {
      const city=searchCities(rows,name)[0];
      assert.match(city.id,/^geonames-/);
      module.rememberGuide({...guide,...city,places:[]});recent.unshift(city);
    }
    const cached=module.savedCities(),choices=module.withGuideAvailability(recent,cached);
    assert.equal(cached.length,8);assert.equal(choices.length,9);
    assert.equal(choices.find(city=>city.name==='Lisbon').guideAvailability,'missing');
    assert.equal(choices.find(city=>city.name==='Apia').guideAvailability,'downloaded');
    assert.equal(module.savedGuide(recent.at(-1).id),null);
    assert.ok(recent.every(city=>!Object.hasOwn(city,'guideAvailability')),'display projection leaves geographic metadata unchanged');
    assert.deepEqual(choices.map(city=>city.id),recent.map(city=>city.id));
    const extra=searchCities(rows,'Seoul')[0];
    module.rememberGuide({...guide,...extra,places:[]},{getItem:store.getItem,setItem(){throw Error('quota');}});
    const sessionChoices=module.withGuideAvailability([extra,...recent],module.savedCities());
    assert.equal(sessionChoices[0].guideAvailability,'session');
    assert.equal(module.readGuides(store).length,8,'failed write leaves existing disk guides intact');
    const restarted=module.withGuideAvailability(module.readGuides(store),module.readGuides(store));
    assert.equal(restarted.some(city=>city.id===extra.id||city.name==='Lisbon'),false);
    assert.ok(restarted.every(city=>city.guideAvailability==='downloaded'));
  } finally {globalThis.localStorage=original;}
});

test('an old guide takes the new names and places, and keeps its photos and what it alone has',()=>{
 const photo=expanded(1).places[0].remotePhoto,at=(id,name,lat,extra={})=>({...place,id,name,lat,lng:139.77,remotePhoto:undefined,...extra});
 const old={...guide,made:undefined,places:[at('ofm-1','おもちゃ博物館',35.7,{remotePhoto:photo}),at('ofm-9','Gone Cafe',35.71)]};
 const fresh=validateGuide({...guide,made:GUIDE_MADE,builtAt:'2026-12-23T12:00:00Z',places:[at('ofm-1','Toy Museum',35.7,{alias:'おもちゃ博物館'}),at('ofm-2','New Cafe',35.72)]});
 const next=renewGuide(validateGuide(old),[fresh]);
 assert.deepEqual(next.places.map(p=>p.name),['Toy Museum','New Cafe','Gone Cafe']);
 assert.equal(next.made,GUIDE_MADE);assert.equal(next.imagesAt,null);assert.equal(next.builtAt,'2026-12-23T12:00:00Z');
 assert.equal(next.places[0].remotePhoto?.author,photo.author);
});
