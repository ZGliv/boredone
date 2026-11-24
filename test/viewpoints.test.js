import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectAreaPlaces} from '../server/offline-area.js';
import {isVenue,venueGroup,matchesVenueMood} from '../src/venues.js';
import {kindLabel} from '../src/city/placeText.js';
import {kindPlural,makeBoard} from '../src/cityBoard.js';
import {kindIcon} from '../src/ui/icons.js';
import {validateGuide} from '../src/city/worldCities.js';
import {makeSave} from '../src/saves.js';
import {directions} from '../src/app/routes.js';
import {decideTonight} from '../src/decide.js';
const {features}=JSON.parse(readFileSync(new URL('./fixtures/viewpoint-pois.json',import.meta.url)));
const lisbon={lat:38.71667,lng:-9.13333,radius:3000,category:'all'};
const hongkong={...lisbon,lat:22.28552,lng:114.15769};
test('captured named Point viewpoints enter guides while generic attractions and landmarks remain excluded',()=>{
 for(const [city,input] of [['Lisbon',lisbon],['Hong Kong',hongkong]]){
  const expected=features.filter(p=>p.city===city&&p.kind==='viewpoint');
  assert.equal(new Set(expected.map(p=>p.name)).size,3,'captured duplicate nodes retain existing dedup behavior');
  const places=selectAreaPlaces([...features,...features],input,360);
  assert.deepEqual(new Set(places.map(p=>p.name)),new Set(expected.map(p=>p.name)));
  assert.deepEqual(selectAreaPlaces(features,{...input,category:'outdoors'},360),places);
  for(const p of places){const raw=expected.find(x=>x.name===p.name);assert.equal(raw.geometry,'Point');assert.equal(raw.kind,'viewpoint');assert.equal(raw.class,'attraction');assert.equal(p.id,`ofm-${raw.id}-${raw.lat.toFixed(5)}-${raw.lng.toFixed(5)}`);assert.equal(p.lat,raw.lat);assert.equal(p.lng,raw.lng);assert.equal(p.hours,'');assert.equal(p.fee,'');assert.equal(p.access,'');}
  assert.equal(selectAreaPlaces(features,input,1).length,1);
 }
 for(const category of ['attraction','artwork','monument','shop','garden'])assert.equal(isVenue({category}),false,category);
 const raw=features.find(p=>p.kind==='viewpoint');
 assert.equal(selectAreaPlaces([{...raw,name:''},{...raw,lat:NaN},{...raw,lat:0}],lisbon).length,0);
});
test('viewpoints retain Outdoors labels, saved identity and Tonight eligibility',()=>{
 const places=selectAreaPlaces(features,lisbon,360);
 assert.equal(venueGroup('viewpoint'),'outdoors');assert.ok(matchesVenueMood(places[0],'outdoors'));
 assert.equal(kindLabel('viewpoint'),'Viewpoint');assert.equal(kindPlural('viewpoint'),'viewpoints');assert.equal(kindIcon('viewpoint'),'tree');
 assert.deepEqual(makeBoard({cityId:'lisbon',edition:'fixture',places}).kinds,['viewpoint']);
 const result=decideTonight({places,family:'outdoors',seed:1,context:{now:'2026-11-15T18:00:00+00:00',location:lisbon}});
 assert.equal(result.pool,3);assert.ok(result.picks.every(p=>p.place.category==='viewpoint'));
 const guide=validateGuide({id:'geonames-2267057',name:'Lisbon',detail:'Lisbon, PT',center:lisbon,release:'fixture',builtAt:'2026-11-15T04:20:01Z',places});
 const saved=JSON.parse(JSON.stringify(makeSave({place:guide.places[0]})));
 assert.equal(saved.place.id,places[0].id);assert.equal(saved.place.lat,places[0].lat);assert.equal(saved.place.lng,places[0].lng);
 assert.equal(directions(saved.place),directions(places[0]));
});
