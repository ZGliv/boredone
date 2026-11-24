import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectAreaPlaces} from '../server/offline-area.js';
import {venueGroup,isVenue} from '../src/venues.js';
import {kindLabel} from '../src/city/placeText.js';
import {kindPlural,makeBoard} from '../src/cityBoard.js';
import {kindIcon} from '../src/ui/icons.js';
import {decideTonight} from '../src/decide.js';
import {filterPlaceNames} from '../src/done/boardView.js';
import {validateGuide} from '../src/city/worldCities.js';
import {makeSave} from '../src/saves.js';
import {directions} from '../src/app/routes.js';
const {features}=JSON.parse(readFileSync(new URL('./fixtures/bookshop-pois.json',import.meta.url)));
const lisbon={lat:38.71667,lng:-9.13333,radius:3000,category:'all'};
const pittsburgh={...lisbon,lat:40.44062,lng:-79.99589};

test('captured exact bookshop subtypes enter world guides without broad library or shop admission',()=>{
 for(const input of [lisbon,pittsburgh]){
  const places=selectAreaPlaces([...features,...features],input,360);
  const expected=features.filter(p=>p.kind==='books' && Math.abs(p.lat-input.lat)<1);
  assert.equal(places.length,expected.length);
  assert.deepEqual(new Set(places.map(p=>p.name)),new Set(expected.map(p=>p.name)));
  assert.deepEqual(selectAreaPlaces(features,{...input,category:'culture'},360),places);
  for(const place of places){
   const raw=expected.find(p=>p.name===place.name);
   assert.equal(raw.geometry,'Point');assert.equal(raw.properties.subclass,'books');
   assert.equal(place.id,`ofm-${raw.id}-${raw.lat.toFixed(5)}-${raw.lng.toFixed(5)}`);
   assert.equal(place.lat,raw.lat);assert.equal(place.lng,raw.lng);
   assert.match(place.sourceUrl,/openstreetmap\.org/);
   assert.equal(place.hours,'');assert.equal(place.fee,'');assert.equal(place.access,'');
  }
  assert.equal(selectAreaPlaces(features,input,1).length,1);
 }
 for(const category of ['library','shop','gift','stationery','publisher'])assert.equal(isVenue({category}),false,category);
 const real=features.find(p=>p.kind==='books');
 assert.equal(selectAreaPlaces([{...real,name:''},{...real,lat:NaN},{...real,lat:0}],lisbon).length,0);
});

test('bookshops use existing culture grouping, readable labels, and Tonight eligibility',()=>{
 const places=selectAreaPlaces(features,lisbon,360);
 assert.equal(venueGroup('books'),'culture');assert.equal(kindIcon('books'),'columns');
 assert.equal(kindLabel('books'),'Bookshop');assert.equal(kindPlural('books'),'bookshops');
 const board=makeBoard({cityId:'lisbon',edition:'fixture',places});assert.deepEqual(board.kinds,['books']);
 assert.deepEqual(filterPlaceNames(places,'bertrand').map(p=>p.name),['Livraria Bertrand - Chiado']);
 const picks=decideTonight({places,family:'culture',seed:'bookshop-fixture',context:{now:'2026-11-15T18:00:00+00:00',location:lisbon}});
 assert.equal(picks.familyCounts.culture,places.length);assert.equal(picks.pool,places.length);
 assert.ok(picks.picks.every(p=>p.kind==='place'&&p.place.category==='books'));
});

test('bookshop guide IDs and saved Maps coordinates survive validation and snapshot roundtrip',()=>{
 const places=selectAreaPlaces(features,lisbon,360);
 const guide=validateGuide({id:'geonames-2267057',name:'Lisbon',detail:'Lisbon, PT',center:lisbon,release:'fixture',builtAt:'2026-11-15T04:20:01Z',places});
 assert.deepEqual(guide.places.map(p=>p.id),places.map(p=>p.id));
 const book=places.find(p=>p.name==='Livraria Bertrand - Chiado');
 const saved=JSON.parse(JSON.stringify(makeSave({place:book})));
 assert.equal(saved.place.id,book.id);assert.equal(saved.place.lat,book.lat);assert.equal(saved.place.lng,book.lng);
 assert.equal(directions(saved.place),'https://www.google.com/maps/search/Livraria%20Bertrand%20-%20Chiado/@38.71066,-9.14116,17z');
});
