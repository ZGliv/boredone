import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectAreaPlaces } from '../server/offline-area.js';
import { VENUE_KINDS, venueGroup, matchesVenueMood } from '../src/venues.js';
import { placeKind } from '../src/exploration.js';
import { kindIcon, ICONS } from '../src/ui/icons.js';
import { kindPlural, makeBoard } from '../src/cityBoard.js';
import { cityFromPack } from '../src/city/cityPlaces.js';
import { validateGuide, rememberGuide, readGuides } from '../src/city/worldCities.js';
import { placeFeatures } from '../src/map/markers.js';
const {features}=JSON.parse(readFileSync(new URL('./fixtures/outing-pois.json',import.meta.url)));
const local={lat:40.27785,lng:-80.08394,radius:3000,category:'all'};
const added=new Set(['viewpoint','books','park','museum','gallery','art_gallery','arts_centre']);

test('real named Point parks and cultural venues enter bounded discovery with source identity intact',()=>{
 const localPlaces=selectAreaPlaces([...features,...features],local,360);
 assert.deepEqual(localPlaces.map(p=>p.name).sort(),['Elm Grove Park','Hays Park','Peterswood Park','Rolling Hills Park']);
 const pittsburgh=selectAreaPlaces(features,{...local,lat:40.44062,lng:-79.99589},360);
 for(const name of ['Moonshot Museum','Kamin Science Center','Randyland','Mattress Factory','707 Penn Gallery'])assert.ok(pittsburgh.some(p=>p.name===name),name);
 const lisbon=selectAreaPlaces(features,{...local,lat:38.71667,lng:-9.13333},360);
 assert.deepEqual(lisbon.map(p=>p.name),['Atelier RR'],'garden, transport dock and post office remain excluded');
 assert.equal(selectAreaPlaces([{id:1,name:'Private garden fixture',kind:'garden',class:'park',...local,access:'private'}],local).length,0,'broad park class does not override garden subtype');
 assert.equal(selectAreaPlaces(features,local,2).length,2);
 for(const place of [...localPlaces,...pittsburgh,...lisbon]){
  assert.match(place.id,/^ofm-/);assert.equal(place.hours,'');assert.equal(place.access,'');assert.equal(place.fee,'');assert.match(place.sourceUrl,/openstreetmap\.org/);
 }
});

test('new outing categories retain map icons, Board labels and filtered family membership',()=>{
 assert.equal(venueGroup('park'),'outdoors');assert.equal(placeKind('park'),'garden');assert.equal(kindIcon('park'),'tree');assert.ok(ICONS.tree);
 for(const kind of ['museum','gallery','art_gallery','arts_centre']){
  assert.equal(venueGroup(kind),'culture');assert.ok(matchesVenueMood({category:kind},'culture'));assert.equal(kindIcon(kind),'columns');assert.equal(placeKind(kind),'gallery');
 }
 assert.ok(matchesVenueMood({category:'park'},'outdoors'));assert.equal(matchesVenueMood({category:'museum'},'outdoors'),false);
 assert.equal(kindPlural('gallery'),'galleries');assert.equal(kindPlural('art_gallery'),'art galleries');assert.equal(kindPlural('arts_centre'),'arts centres');
 const places=selectAreaPlaces(features,local,360),board=makeBoard({cityId:'local',edition:'fixture',places});
 assert.equal(board.total,4);assert.deepEqual(board.kinds,['park']);
 assert.ok(placeFeatures(places).features.every(p=>p.properties.icon==='tree'));
});

test('new park guides survive validated storage without touching existing outing snapshots',()=>{
 const places=selectAreaPlaces(features,local,360);
 const guide={id:'geonames-5201752',name:'McMurray',detail:'Pennsylvania, US',center:{lat:local.lat,lng:local.lng},release:'source-fixture',builtAt:'2026-11-14T12:00:00Z',places};
 const journal=JSON.stringify({id:'existing-save',place:places[0],notes:'Keep my note'}),values=new Map([['boredone.journal',journal]]);
 const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 assert.equal(validateGuide(guide).places.length,4);assert.equal(rememberGuide(guide,storage),true);
 assert.deepEqual(readGuides(storage)[0].places.map(p=>p.id),places.map(p=>p.id));assert.equal(values.get('boredone.journal'),journal);
});

test('existing curated pack membership is identical under the widened taxonomy',()=>{
 for(const name of ['pittsburgh','pittsburgh-metro','columbus']){
  const pack=JSON.parse(readFileSync(new URL(`../data/city-packs/${name}.json`,import.meta.url)));
  assert.equal(pack.places.filter(p=>added.has(p.category?.replaceAll(' ','_'))).length,0,name);
  const current=cityFromPack(pack).places;
  assert.ok(current.every(p=>VENUE_KINDS.has(p.category.replaceAll(' ','_'))&&!added.has(p.category.replaceAll(' ','_'))),name);
 }
});

test('one place mapped twice is one place, also when only one copy has its English name',()=>{
 const input={lat:35.7,lng:139.7,radius:3000,category:'all'},copy={kind:'museum',class:'museum',lat:35.7,lng:139.7};
 const found=selectAreaPlaces([{...copy,id:1,name:'おもちゃ博物館'},{...copy,id:2,name:'Toy Museum',alias:'おもちゃ博物館',lat:35.7002}],input,360);
 assert.deepEqual(found.map(p=>p.name),['Toy Museum']);
});
