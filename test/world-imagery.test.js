import test from 'node:test';
import assert from 'node:assert/strict';
import {selectCityArticle,selectWikidataCity,selectLinkedCityArticle,createPlaceImageService} from '../server/place-images.js';
import {validPhoto,validArticleUrl,attachImagery,withGuidePhotos,fetchImagery} from '../src/city/worldImagery.js';
import {mergeArea,validateGuide,withinCityArea} from '../src/city/worldCities.js';
import {isBikeShareStation} from '../src/venues.js';
import {selectAreaPlaces} from '../server/offline-area.js';
import {decideTonight} from '../src/decide.js';
import {placeFeatures,markerTier} from '../src/map/markers.js';
const photo={url:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Theatre.jpg',sourceUrl:'https://commons.wikimedia.org/wiki/File:Theatre.jpg',author:'Photographer',license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',title:'Theatre.jpg'};
const place={id:'ofm-1',name:'Teatro Politeama',lat:38.72,lng:-9.14,category:'theatre',address:'',website:'',source:'OSM',sourceUrl:'https://www.openstreetmap.org/',hours:'',fee:'',access:''};
const guide={id:'geonames-2267057',name:'Lisbon',detail:'Lisbon, PT',center:{lat:38.72,lng:-9.14},release:'test',builtAt:'2026-11-14T23:00:00Z',places:[place],areas:[{center:{lat:38.72,lng:-9.14},radius:3000,fetchedAt:'2026-11-14T23:00:00Z'}]};
test('city covers require exact city identity and nearby coordinates, never namesakes or flags',()=>{
 const base={title:'Lisbon',pageimage:'Lisbon panorama.jpg',coordinates:[{lat:38.72,lon:-9.14,globe:'earth'}]};
 const input={city:'Lisbon',lat:38.72,lng:-9.14};
 assert.equal(selectCityArticle([base],input),base);
 assert.equal(selectCityArticle([{...base,coordinates:[{lat:44,lon:-71}]}],input),null);
 assert.equal(selectCityArticle([{...base,pageimage:'Flag of Lisbon.png'}],input),null);
 assert.equal(selectCityArticle([{...base,title:'Lisbon Cathedral'}],input),null);
 assert.equal(selectCityArticle([{...base,title:'Lisbon (electoral district)'}],input),null,'a nearby political district is not the city');
 const district={pageid:11743903,title:'Cambridge (provincial electoral district)',pageimage:'Cambridge_riding.PNG',coordinates:[{lat:43.348,lon:-80.335,globe:'earth'}]};
 assert.equal(selectCityArticle([district],{city:'Cambridge',lat:43.3601,lng:-80.31269}),null,'real Ontario electoral-district article is not a city cover');
});
test('venue photos require identity and location, keep original id, and never inherit the city cover',()=>{
 const result={cover:photo,coverChecked:true,fetchedAt:'2026-11-15T00:00:00Z',places:[{...place,id:'wiki-2',photo}]};
 const enriched=attachImagery(guide,result);
 assert.equal(enriched.places[0].id,'ofm-1');assert.equal(enriched.places[0].remotePhoto.author,'Photographer');
 assert.ok(enriched.cityPhoto);
 assert.equal(attachImagery(guide,{...result,places:[]}).places[0].remotePhoto,undefined);
 assert.equal(attachImagery(guide,{...result,places:[{...place,lat:40,photo}]}).places[0].remotePhoto,undefined);
 assert.equal(attachImagery(guide,{...result,places:[{...place,name:'Unrelated landmark',photo}]}).places[0].remotePhoto,undefined);
 assert.equal(validPhoto({...photo,url:'https://example.com/photo.jpg'}),null);
 assert.equal(validPhoto({...photo,license:'All rights reserved'}),null);
 assert.equal(validPhoto({...photo,license:'CC BY-NC 4.0'}),null);
 const saved=validateGuide(enriched);assert.equal(saved.places[0].remotePhoto.author,'Photographer');
 const rendered=withGuidePhotos(saved.places);assert.equal(markerTier(rendered[0]),2);assert.equal(placeFeatures(rendered).features[0].properties.photo,-1);assert.ok(placeFeatures(rendered).features[0].properties.remote);
});
test('additional areas deduplicate conservatively, preserve snapshots, city center and photos',()=>{
 const rich={...guide,places:[{...place,remotePhoto:photo}]};
 const addition={...guide,center:{lat:38.75,lng:-9.14},places:[{...place,id:'ofm-other-id',lat:38.72001},{...place,id:'new',name:'Another theatre',lat:38.75}],areas:[{center:{lat:38.75,lng:-9.14},radius:3000,fetchedAt:'2026-11-15T00:00:00Z'}]};
 const merged=mergeArea(rich,addition);assert.equal(merged.places.length,2);assert.equal(merged.places[0].id,place.id);assert.equal(merged.places[0].remotePhoto.author,'Photographer');assert.deepEqual(merged.center,guide.center);assert.equal(merged.areas.length,2);assert.equal(rich.places.length,1);
 assert.throws(()=>mergeArea(rich,{...addition,id:'geonames-1'}),/another city/);
});
test('imagery service bounds requests, caches complete results and rejects unlicensed local images',async()=>{
 let calls=0;
 const service=createPlaceImageService({fetcher:async url=>{
  calls++;const u=new URL(url);assert.ok(['en.wikipedia.org','pt.wikipedia.org','commons.wikimedia.org'].includes(u.hostname));
  if(u.hostname==='commons.wikimedia.org')return Response.json({query:{pages:{1:{title:'File:Theatre.jpg',imageinfo:[{thumburl:photo.url,descriptionurl:photo.sourceUrl,extmetadata:{Artist:{value:photo.author},LicenseShortName:{value:photo.license},LicenseUrl:{value:photo.licenseUrl}}}]}}}});
  return Response.json({query:{pages:{1:{title:'Lisbon',pageid:1,pageimage:'Theatre.jpg',coordinates:[{lat:38.72,lon:-9.14,globe:'earth'}]}}}});
 }});
 const input={city:'Lisbon',country:'PT',lat:38.72,lng:-9.14,radius:3000,category:'all',cover:true};
 const first=await service(input);assert.equal(calls,3);assert.ok(first.cover);assert.equal(await service(input),first);assert.equal(calls,3);
});

test('area discovery stays in its metro and handles date-line/high-latitude distances',()=>{
 assert.ok(withinCityArea(guide,{lat:38.74,lng:-9.19}));
 assert.equal(withinCityArea(guide,{lat:35.69,lng:139.69}),false);
 assert.ok(withinCityArea({center:{lat:80,lng:179.5}},{lat:80,lng:-179.5}));
 assert.equal(withinCityArea(guide,{lat:NaN,lng:0}),false);
});

test('numbered bike-share docks are not outing suggestions; real bike tours stay',()=>{
 const dock={...place,id:'dock',name:'Bicicletas Gira Estação 308',category:'bicycle rental'};
 const tour={...dock,id:'tour',name:'Lisbon Bike Tours and Rentals'};
 assert.ok(isBikeShareStation(dock));assert.equal(isBikeShareStation(tour),false);
 assert.equal(selectAreaPlaces([{...dock,kind:'bicycle_rental'},{...tour,kind:'bicycle_rental'}],{...guide.center,radius:3000,category:'all'}).length,1);
 const result=decideTonight({places:[dock,tour],context:{now:'2026-11-14T18:00:00-05:00',location:guide.center},seed:1});
 assert.ok(result.picks.every(p=>p.place?.id!=='dock'));
});

test('empty or invalid cached area lists recover a valid home area for image retry',()=>{
 for(const areas of [[],[{center:{lat:NaN,lng:0},radius:3000,fetchedAt:guide.builtAt}]]){
  const restored=validateGuide({...guide,areas});assert.equal(restored.areas.length,1);assert.deepEqual(restored.areas[0].center,guide.center);
 }
});

const statement=value=>({rank:'normal',mainsnak:{snaktype:'value',datavalue:{value}}});
const identityEntity={id:'Q49111',labels:{en:{value:'Cambridge'}},aliases:{en:[{value:'City of Cambridge'}]},claims:{
 P1566:[statement('4931972')],P625:[statement({latitude:42.375,longitude:-71.106,globe:'http://www.wikidata.org/entity/Q2'})],P18:[statement('Cambridge Skyline.jpg')]}};
const identityInput={city:'Cambridge',country:'US',geonames:'4931972',lat:42.3751,lng:-71.10561,radius:3000,cover:true};
test('city identity fallback requires unique exact GeoNames claim, label and Earth coordinates',()=>{
 assert.equal(selectWikidataCity([identityEntity],identityInput).identityUrl,'https://www.wikidata.org/wiki/Q49111');
 assert.ok(selectWikidataCity([identityEntity],{...identityInput,city:'City of Cambridge'}));
 for(const input of [{...identityInput,geonames:'2653941'},{...identityInput,city:'Cambridge University'},{...identityInput,lat:52.2,lng:0.11667}])assert.equal(selectWikidataCity([identityEntity],input),null);
 const changed=(property,values)=>({...identityEntity,claims:{...identityEntity.claims,[property]:values}});
 assert.equal(selectWikidataCity([changed('P1566',[{...statement('4931972'),rank:'deprecated'}])],identityInput),null);
 assert.equal(selectWikidataCity([changed('P625',[statement({latitude:42.375,longitude:-71.106,globe:'http://www.wikidata.org/entity/Q111'})])],identityInput),null);
 assert.equal(selectWikidataCity([changed('P18',[statement('Flag of Cambridge.png')])],identityInput),null);
 const conflict={...changed('P625',[statement({latitude:52.2,longitude:0.11667,globe:'http://www.wikidata.org/entity/Q2'})]),id:'Q999'};
 assert.equal(selectWikidataCity([identityEntity,conflict],identityInput),null,'conflicting exact-ID claims are unavailable, even if only one is nearby');
});

test('identity fallback adds at most two calls, caches claims, revalidates every caller, and keeps Commons license checks',async()=>{
 let calls=0,identityCalls=0,license='CC BY-SA 4.0';
 const fetcher=async url=>{
  calls++;const u=new URL(url),p=u.searchParams;
  if(u.hostname==='www.wikidata.org'){identityCalls++;
   if(p.get('action')==='query'){assert.equal(p.get('srsearch'),'haswbstatement:P1566=4931972');return Response.json({query:{search:[{title:'Q49111'}]}});}
   return Response.json({entities:{Q49111:identityEntity}});
  }
  if(u.hostname==='commons.wikimedia.org')return Response.json({query:{pages:{1:{title:'File:Cambridge Skyline.jpg',imageinfo:[{thumburl:photo.url,descriptionurl:photo.sourceUrl,extmetadata:{Artist:{value:photo.author},LicenseShortName:{value:license},LicenseUrl:{value:photo.licenseUrl}}}]}}}});
  return Response.json({query:{pages:{}}});
 };
 const service=createPlaceImageService({fetcher});
 const result=await service(identityInput);assert.ok(result.cover);assert.equal(result.identityAttempted,true);assert.equal(result.cover.articleUrl,'https://www.wikidata.org/wiki/Q49111');assert.equal(calls,5);assert.equal(identityCalls,2);
 assert.equal(await service(identityInput),result);assert.equal(calls,5);
 assert.equal((await service({...identityInput,lat:52.2,lng:0.11667})).cover,null);assert.equal(identityCalls,2,'cached claims still reject wrong coordinates');
 assert.equal((await service({...identityInput,city:'Cambridge University'})).cover,null);assert.equal(identityCalls,2);
 license='FAL';assert.equal((await service({...identityInput,lat:42.3752})).cover,null,'identity does not authorize unsupported licenses');
});

test('identity provider errors preserve available venue results and expose partial retry state',async()=>{
 const service=createPlaceImageService({fetcher:async url=>{
  const u=new URL(url);if(u.hostname==='www.wikidata.org')return Response.json({error:'unavailable'},{status:503});
  if(u.hostname==='commons.wikimedia.org')return Response.json({query:{pages:{1:{title:'File:Theatre.jpg',imageinfo:[{thumburl:photo.url,descriptionurl:photo.sourceUrl,extmetadata:{Artist:{value:photo.author},LicenseShortName:{value:photo.license}}}]}}}});
  return Response.json({query:{pages:{1:{title:'Fixture theatre',pageid:1,pageimage:'Theatre.jpg',coordinates:[{lat:identityInput.lat,lon:identityInput.lng,globe:'earth'}]}}}});
 }});
 const result=await service(identityInput);assert.equal(result.cover,null);assert.equal(result.partial,true);assert.equal(result.places.length,1);assert.equal(result.identityAttempted,true);
 const updated=attachImagery(guide,result);assert.equal(updated.identityAttempted,true);
 assert.equal(attachImagery(updated,{places:[],fetchedAt:result.fetchedAt,identityAttempted:false}).identityAttempted,true,'an area without a cover lookup keeps the completed compatibility retry');
});

test('client includes only the selected city GeoNames identifier for imagery identity',async()=>{
 let params;await fetchImagery({...guide,id:'geonames-4931972'},guide.areas[0],{retryPartial:true,fetcher:async url=>{params=new URL(url,'http://local').searchParams;return Response.json({});}});
 assert.equal(params.get('geonames'),'4931972');assert.equal(params.get('retry'),'1');assert.equal(Number(params.get('cityLat')),guide.center.lat);assert.equal(Number(params.get('cityLng')),guide.center.lng);
});

test('explicit retry bypasses cached partial responses, coalesces recovery, and keeps successful caching',async()=>{
 let failed=true,calls=0;
 const service=createPlaceImageService({fetcher:async url=>{
  calls++;const u=new URL(url);
  if(u.hostname==='www.wikidata.org'){
   if(failed)return Response.json({error:'temporary'},{status:503});
   if(u.searchParams.get('action')==='query')return Response.json({query:{search:[{title:'Q49111'}]}});
   return Response.json({entities:{Q49111:identityEntity}});
  }
  if(u.hostname==='commons.wikimedia.org')return Response.json({query:{pages:{1:{title:'File:Cambridge Skyline.jpg',imageinfo:[{thumburl:photo.url,descriptionurl:photo.sourceUrl,extmetadata:{Artist:{value:photo.author},LicenseShortName:{value:photo.license}}}]}}}});
  return Response.json({query:{pages:{}}});
 }});
 const first=await service(identityInput);assert.equal(first.partial,true);const failedCalls=calls;failed=false;
 assert.equal(await service(identityInput),first);assert.equal(calls,failedCalls,'automatic requests reuse the partial cache');
 const [recovered,shared]=await Promise.all([service(identityInput,{retryPartial:true}),service(identityInput,{retryPartial:true})]);
 assert.equal(recovered.partial,false);assert.ok(recovered.cover);assert.equal(shared,recovered);assert.equal(calls-failedCalls,5,'one bounded recovery job');
 const successfulCalls=calls;assert.equal(await service(identityInput,{retryPartial:true}),recovered);assert.equal(calls,successfulCalls,'explicit retries retain complete successful caching');
});

test('legacy city covers are withheld for one strict recheck without losing places or venue photos',()=>{
 const legacy={...guide,cityPhoto:photo,places:[{...place,remotePhoto:photo}],imagesAt:'2026-11-14T23:00:00Z'};
 const restored=validateGuide(legacy);assert.equal(restored.cityPhoto,null);assert.ok(restored.places[0].remotePhoto);assert.equal(restored.places.length,1);
 const checked=attachImagery(restored,{cover:null,coverChecked:true,identityAttempted:true,places:[],fetchedAt:'2026-11-15T00:00:00Z'});
 assert.equal(checked.coverChecked,true);assert.equal(checked.cityPhoto,null);assert.equal(validateGuide(checked).coverChecked,true);
 const verified=attachImagery(restored,{cover:photo,coverChecked:true,places:[],fetchedAt:'2026-11-15T00:00:00Z'});
 assert.ok(validateGuide(verified).cityPhoto);
 assert.ok(attachImagery(verified,{cover:null,coverChecked:true,partial:true,places:[],fetchedAt:'2026-11-15T01:00:00Z'}).cityPhoto,'a source failure preserves already-verified cover');
});

test('city cover identity uses the original city center when discovering a distant metro area',()=>{
 const distant={...identityInput,lat:42.7751,cityLat:identityInput.lat,cityLng:identityInput.lng};
 assert.ok(selectWikidataCity([identityEntity],distant));
 const article={title:'Cambridge',pageimage:'Cambridge Skyline.jpg',coordinates:[{lat:identityInput.lat,lon:identityInput.lng,globe:'earth'}]};
 assert.equal(selectCityArticle([article],distant),article);
 assert.equal(selectWikidataCity([identityEntity],{...distant,cityLat:52.2,cityLng:0.11667}),null,'wrong home city still fails even if venue search happens nearby');
});

test('native-script city identity uses all authoritative labels without relaxing exact matching',async()=>{
 const native={...identityEntity,id:'Q3087537',labels:{en:{value:'Petrovec'},mk:{value:'Петровец'}},aliases:{},claims:{
  P1566:[statement('787072')],P625:[statement({latitude:41.93889,longitude:21.615,globe:'http://www.wikidata.org/entity/Q2'})],P18:[statement('Petrovec village.JPG')]}};
 const input={city:'Петровец',country:'MK',geonames:'787072',lat:41.93889,lng:21.615,radius:3000,cover:true};
 let calls=0;
 const service=createPlaceImageService({fetcher:async url=>{
  calls++;const u=new URL(url),params=u.searchParams;
  if(u.hostname==='www.wikidata.org'){
   if(params.get('action')==='query')return Response.json({query:{search:[{title:'Q3087537'}]}});
   assert.equal(params.has('languages'),false,'Wikidata must not filter out the exact native label');
   return Response.json({entities:{Q3087537:native}});
  }
  if(u.hostname==='commons.wikimedia.org')return Response.json({query:{pages:{1:{title:'File:Petrovec village.JPG',imageinfo:[{thumburl:photo.url,descriptionurl:photo.sourceUrl,extmetadata:{Artist:{value:photo.author},LicenseShortName:{value:photo.license}}}]}}}});
  return Response.json({query:{pages:{}}});
 }});
 const result=await service(input);assert.ok(result.cover);assert.equal(result.cover.articleUrl,'https://www.wikidata.org/wiki/Q3087537');assert.equal(calls,5);
 assert.equal(selectWikidataCity([native],{...input,city:'Петровец University'}),null);
 assert.equal(selectWikidataCity([native,{...native,id:'Q999'}],input),null,'all-language metadata does not resolve conflicting IDs by guessing');
});


const springfieldInput={city:'Springfield',country:'US',geonames:'4409896',lat:37.21533,lng:-93.29824,radius:3000,cover:true};
const springfieldEntity={id:'Q135615',labels:{en:{value:'Springfield'}},claims:{P1566:[statement('4409896')],P625:[statement({latitude:37.21527778,longitude:-93.29833333,globe:'http://www.wikidata.org/entity/Q2'})],P18:[statement('ParkCentralSquarefountainbyCVBCS.jpg')]},sitelinks:{enwiki:{title:'Springfield, Missouri'}}};
const springfieldArticle={pageid:150728,title:'Springfield, Missouri',pageimage:'Downtown_Springfield,_MO_and_Hammons_Field.jpg',pageprops:{wikibase_item:'Q135615'},coordinates:[{lat:37.21527778,lon:-93.29833333,globe:'earth'}]};
function imagePage(file,license='CC BY-SA 4.0',author='Source photographer'){
 return {title:'File:'+file,imageinfo:[{thumburl:photo.url,descriptionurl:'https://commons.wikimedia.org/wiki/File:'+file.replaceAll(' ','_'),extmetadata:{Artist:{value:author},LicenseShortName:{value:license},LicenseUrl:{value:photo.licenseUrl}}}]};
}
function springfieldFixture({article=springfieldArticle,license='CC BY-SA 4.0',author='Source photographer',malformed=false,seen=false,many=false}={}){
 const calls=[],files=[];
 const fetcher=async url=>{
  const u=new URL(url),p=u.searchParams;calls.push(u);
  if(u.hostname==='www.wikidata.org'){
   if(p.get('action')==='query')return Response.json({query:{search:[{title:'Q135615'}]}});
   assert.equal(p.get('sitefilter'),'enwiki');return Response.json({entities:{Q135615:springfieldEntity}});
  }
  if(u.hostname==='commons.wikimedia.org'){
   const names=p.get('titles').split('|').map(f=>f.slice(5));files.push(...names);
   return Response.json({query:{pages:Object.fromEntries(names.map((file,i)=>[i,imagePage(file,file==='ParkCentralSquarefountainbyCVBCS.jpg'?'FAL':license,author)]))}});
  }
  if(p.has('titles'))return Response.json(malformed?{}:{query:{pages:{1:article}}});
  const pages=seen&&p.get('generator')==='geosearch'?{1:springfieldArticle}:many&&p.get('generator')==='geosearch'?Object.fromEntries(Array.from({length:50},(_,i)=>[i,{title:'Venue '+i,pageid:i+1,pageimage:`Venue ${i}.jpg`,coordinates:[{lat:37.215,lon:-93.298,globe:'earth'}]}])):{};
  return Response.json({query:{pages}});
 };
 return {fetcher,calls,files};
}
test('Springfield uses its reciprocal city article only after the FAL primary fails',async()=>{
 const fixture=springfieldFixture(),service=createPlaceImageService(fixture);
 const result=await service(springfieldInput);assert.equal(result.partial,false);assert.equal(result.cover.title,springfieldArticle.pageimage);assert.equal(result.cover.license,'CC BY-SA 4.0');assert.equal(result.cover.articleUrl,'https://en.wikipedia.org/?curid=150728');assert.equal(fixture.calls.length,7);assert.equal(await service(springfieldInput),result);assert.equal(fixture.calls.length,7);
});
test('linked city alternate retains exact entity, article, Earth location and license/author requirements',async()=>{
 const identity=selectWikidataCity([springfieldEntity],springfieldInput);
 for(const article of [{...springfieldArticle,pageprops:{wikibase_item:'Q49111'}},{...springfieldArticle,title:'Springfield (electoral district)'},{...springfieldArticle,coordinates:[{lat:42,lon:-71,globe:'earth'}]},{...springfieldArticle,coordinates:[{lat:37.215,lon:-93.298,globe:'moon'}]},{...springfieldArticle,pageimage:'Flag of Springfield.png'}]){
  assert.equal(selectLinkedCityArticle([article],identity,springfieldInput),null);
  const fixture=springfieldFixture({article});assert.equal((await createPlaceImageService(fixture)(springfieldInput)).cover,null);assert.ok(fixture.calls.length<=7);
 }
 for(const options of [{license:'FAL'},{license:'CC BY-NC 4.0'},{author:''}])assert.equal((await createPlaceImageService(springfieldFixture(options))(springfieldInput)).cover,null);
 assert.equal(selectWikidataCity([springfieldEntity,{...springfieldEntity,id:'Q999'}],springfieldInput),null);
});
test('alternate lookup reuses already tested article/image and respects total metadata/file bounds',async()=>{
 const reused=springfieldFixture({seen:true});assert.ok((await createPlaceImageService(reused)(springfieldInput)).cover);assert.equal(reused.calls.length,5);assert.equal(reused.calls.filter(u=>u.hostname==='en.wikipedia.org'&&u.searchParams.has('titles')).length,0);assert.equal(new Set(reused.files).size,reused.files.length);
 const large=springfieldFixture({many:true});assert.ok((await createPlaceImageService(large)(springfieldInput)).cover);assert.equal(large.calls.length,7);assert.ok(large.files.length<=50);
 const exhausted=springfieldFixture();const result=await createPlaceImageService(exhausted)({...springfieldInput,country:'PT'});assert.equal(result.cover,null);assert.equal(exhausted.calls.length,7,'two-language path cannot exceed the existing ceiling');
});
test('malformed alternate responses stay partial and explicit retry can recover',async()=>{
 let malformed=true;const broken=springfieldFixture({malformed:true}),healthy=springfieldFixture();
 const service=createPlaceImageService({fetcher:url=>(malformed?broken:healthy).fetcher(url)});
 const first=await service(springfieldInput);assert.equal(first.partial,true);assert.equal(first.cover,null);
 malformed=false;const recovered=await service(springfieldInput,{retryPartial:true});assert.equal(recovered.partial,false);assert.ok(recovered.cover);assert.equal(healthy.calls.filter(u=>u.hostname==='www.wikidata.org').length,0,'cached identity is revalidated without repeating metadata calls');
});

const apiaInput={city:'Apia',country:'WS',geonames:'4035413',lat:-13.83333,lng:-171.76666,radius:3000,cover:true};
const apiaArticle={title:'Apia',pageid:56828,pageimage:'WS-apia-regierg.jpg',coordinates:[{lat:-13.83333333,lon:-171.75,globe:'earth'}],pageprops:{wikibase_item:'Q36260'}};
const apiaEntity={id:'Q36260',labels:{en:{value:'Apia'}},sitelinks:{enwiki:{title:'Apia'}},claims:{P1566:[statement('4035413')],P625:[statement({latitude:-13.83333,longitude:-171.76666,globe:'http://www.wikidata.org/entity/Q2'})],P18:[statement('Samoa - Apia Govt buildings.jpg')],P8592:[statement('Apia, Samoa.JPG')]}};
function apiaFetcher({entity=apiaEntity,conflict=false,article=apiaArticle,primary=false,articlePhoto=false,aerialLicense='Public domain',aerialAuthor='NASA Astronauts',incomplete=()=>false,noise=0}={}){
 const calls=[],files=[];
 const fetcher=async url=>{
  const u=new URL(url),p=u.searchParams;calls.push(url);
  if(u.hostname==='www.wikidata.org')return p.get('action')==='query'?Response.json({query:{search:[{title:'Q36260'},...(conflict?[{title:'Q999'}]:[])]}}):Response.json({entities:{Q36260:entity,...(conflict?{Q999:{...entity,id:'Q999'}}:{})}});
  if(u.hostname==='commons.wikimedia.org'){
   const titles=p.get('titles').split('|');files.push(...titles);
   if(titles.includes('File:Apia, Samoa.JPG')&&incomplete())return Response.json({query:{pages:{}}});
   const pages=Object.fromEntries(titles.map((title,index)=>{
    const aerial=title==='File:Apia, Samoa.JPG',goodPrimary=(primary&&title==='File:Samoa - Apia Govt buildings.jpg')||(articlePhoto&&title===`File:${article.pageimage}`);
    return [index,{title,...(aerial||goodPrimary?{imageinfo:[{thumburl:photo.url,descriptionurl:`https://commons.wikimedia.org/wiki/${title.replaceAll(' ','_')}`,extmetadata:{Artist:{value:aerial?aerialAuthor:'Primary photographer'},LicenseShortName:{value:aerial?aerialLicense:'CC BY-SA 4.0'}}}]}:{missing:''})}];
   }));return Response.json({query:{pages}});
  }
  return Response.json({query:{pages:{1:article,...Object.fromEntries(Array.from({length:noise},(_,i)=>[i+2,{title:`Venue ${i}`,pageid:i+2,pageimage:`Venue ${i}.jpg`,coordinates:apiaArticle.coordinates}]))}}});
 };
 return {fetcher,calls,files};
}
test('Apia recovers its exact verified aerial image after missing article and unattributed P18 files',async()=>{
 const mock=apiaFetcher(),result=await createPlaceImageService({fetcher:mock.fetcher})(apiaInput);
 assert.equal(result.cover.title,'Apia, Samoa.JPG');assert.equal(result.cover.author,'NASA Astronauts');assert.equal(result.cover.license,'Public domain');assert.equal(result.cover.articleUrl,'https://www.wikidata.org/wiki/Q36260');assert.equal(result.partial,false);assert.equal(result.identityAttempted,true);assert.equal(mock.calls.length,5);
 assert.deepEqual(mock.files,['File:WS-apia-regierg.jpg','File:Samoa - Apia Govt buildings.jpg','File:Apia, Samoa.JPG']);
 const preferred=apiaFetcher({primary:true});assert.equal((await createPlaceImageService({fetcher:preferred.fetcher})(apiaInput)).cover.title,'Samoa - Apia Govt buildings.jpg','usable P18 stays ahead of aerial');
});
test('aerial fallback retains exact identity, nondeprecated depiction, accepted license and author checks',async()=>{
 for(const options of [{conflict:true},{entity:{...apiaEntity,labels:{en:{value:'Another city'}}}},{entity:{...apiaEntity,claims:{...apiaEntity.claims,P625:[statement({latitude:40,longitude:-80,globe:'http://www.wikidata.org/entity/Q2'})]}}},{aerialLicense:'FAL'},{aerialAuthor:''}]){
  const mock=apiaFetcher(options),result=await createPlaceImageService({fetcher:mock.fetcher})(apiaInput);assert.equal(result.cover,null);assert.ok(mock.calls.length<=7);
 }
 for(const claim of [{...statement('Apia, Samoa.JPG'),rank:'deprecated'},statement('Flag of Apia.png'),statement('City|Other.jpg')]){
  const e={...apiaEntity,claims:{...apiaEntity.claims,P8592:[claim],P948:[statement('Some banner.jpg')],P242:[statement('Apia map.png')]}};
  assert.equal(selectWikidataCity([e],apiaInput).aerialImage,null);
 }
});
test('late identity aerial recovery stays within50file and7request ceilings; malformed batches remain retryable',async()=>{
 const crowded=apiaFetcher({noise:50}),result=await createPlaceImageService({fetcher:crowded.fetcher})(apiaInput);assert.ok(result.cover);assert.equal(crowded.files.length,50);assert.equal(new Set(crowded.files).size,50);assert.ok(crowded.calls.length<=7);
 let broken=true;const mock=apiaFetcher({incomplete:()=>broken}),service=createPlaceImageService({fetcher:mock.fetcher});
 const failed=await service(apiaInput);assert.equal(failed.partial,true);assert.equal(failed.cover,null);broken=false;
 assert.equal(await service(apiaInput),failed);const recovered=await service(apiaInput,{retryPartial:true});assert.equal(recovered.partial,false);assert.ok(recovered.cover);assert.ok(mock.calls.length<=10,'cached identity allows bounded retry');
 // Four Wikipedia requests plus Commons leave only two calls: do not start
 // an identity lookup that cannot also validate its image license.
 let calls=0;const limited=createPlaceImageService({fetcher:async url=>{calls++;const u=new URL(url),p=u.searchParams;
  assert.notEqual(u.hostname,'www.wikidata.org');
  if(u.hostname==='commons.wikimedia.org')return Response.json({query:{pages:{1:{title:'File:WS-apia-regierg.jpg',missing:''}}}});
  return Response.json({query:{pages:p.get('generator')==='search'&&u.hostname==='pt.wikipedia.org'?{1:apiaArticle}:{}}});
 }});
 assert.equal((await limited({...apiaInput,country:'PT'})).cover,null);assert.equal(calls,5);
});

test('missing P18 still keeps a verified reciprocal article ahead of aerial imagery',async()=>{
 const entity={...apiaEntity,sitelinks:{enwiki:{title:'Apia, Samoa'}},claims:{...apiaEntity.claims,P18:[]}};
 const article={...apiaArticle,title:'Apia, Samoa'};
 const mock=apiaFetcher({entity,article,articlePhoto:true}),result=await createPlaceImageService({fetcher:mock.fetcher})(apiaInput);
 assert.equal(result.cover.title,article.pageimage);assert.equal(result.cover.articleUrl,'https://en.wikipedia.org/?curid=56828');assert.ok(mock.calls.length<=7);
});


test('matched venue articles retain only exact safe Wikipedia curid links alongside licensed photos',()=>{
 const articleUrl='https://en.wikipedia.org/?curid=25294077';
 const result={places:[{...place,articleUrl,photo}],fetchedAt:'2026-11-15T07:00:00Z'};
 const enriched=attachImagery(guide,result),retained=JSON.parse(JSON.stringify(validateGuide(enriched)));
 assert.equal(retained.places[0].remotePhoto.articleUrl,articleUrl);
 assert.equal(retained.places[0].id,place.id);
 assert.equal(retained.places[0].remotePhoto.sourceUrl,photo.sourceUrl);
 assert.equal(retained.places[0].remotePhoto.author,photo.author);
 assert.equal(withGuidePhotos(retained.places)[0].mapPhoto.credit.articleUrl,articleUrl);
 for(const candidate of [{...place,name:'Unrelated theatre'}, {...place,lat:40}, {...place,photo:{...photo,license:'All rights reserved'}}]){
  const updated=attachImagery(guide,{...result,places:[{photo,articleUrl,...candidate}]});
  assert.equal(updated.places[0].remotePhoto,undefined,'article never bypasses identity/location/license checks');
 }
 assert.equal(attachImagery(guide,{...result,places:[{...place,photo:{...photo,articleUrl}}]}).places[0].remotePhoto.articleUrl,undefined,'candidate article source wins; do not borrow an embedded photo link');
});

test('missing or malformed article metadata omits only the article, preserving usable licensed imagery',()=>{
 for(const url of [undefined,'','http://en.wikipedia.org/?curid=1','https://en.wikipedia.org.evil.test/?curid=1','https://en.wikipedia.org@evil.test/?curid=1','https://user@en.wikipedia.org/?curid=1','https://www.wikipedia.org/?curid=1','https://api.wikipedia.org/?curid=1','https://en.wikipedia.org:444/?curid=1','https://en.wikipedia.org/wiki/Teatro_Aberto','https://en.wikipedia.org/?curid=0','https://en.wikipedia.org/?curid=-1','https://en.wikipedia.org/?curid=1.5','https://en.wikipedia.org/?curid=undefined','https://en.wikipedia.org/?curid=1&curid=2','https://en.wikipedia.org/?curid=1&redirect=elsewhere','https://en.wikipedia.org/?curid=1#other','javascript:alert(1)']){
  assert.equal(validArticleUrl(url),'',String(url));
  const normalized=validPhoto({...photo,articleUrl:url});assert.ok(normalized);assert.equal(normalized.articleUrl,undefined);
 }
 assert.equal(validArticleUrl('https://pt.wikipedia.org/?curid=96050'),'https://pt.wikipedia.org/?curid=96050');
 assert.equal(validArticleUrl('https://zh-min-nan.wikipedia.org/?curid=123'),'https://zh-min-nan.wikipedia.org/?curid=123');
});
