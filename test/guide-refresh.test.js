import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Run the actual effect's asynchronous transitions with inert lifecycle setters.
// Native browser checks separately verify React rendering and map interaction.
const source=readFileSync(new URL('../src/city/useCityData.js',import.meta.url),'utf8');
const body=source.match(/useEffect\(\(\)=>\{([\s\S]*?)\n  \},\[cityId,attempt,waiting\]\);/)[1];
const cached=()=>({id:'geonames-1',status:'ready',error:'',pack:{id:'geonames-1',persisted:false,builtAt:'2026-11-15T00:00:00Z'},guide:{imagesAt:'2026-11-15T00:00:00Z',imagesPartial:true,coverChecked:true},places:[{id:'kept-place'}],board:{id:'kept-board'}});
function harness(initial=cached(),cityId=initial.id,renew=async()=>{}){
  let data=initial,photoStatus='partial',resolve,reject;
  const dataRef={current:initial},imageCalls=[];
  const promise=new Promise((a,b)=>{resolve=a;reject=b;});
  const effect=new Function('cityId','selectedCity','attempt','areaJob','photoJob','setAreaStatus','setAreaMessage','setPhotoStatus','setData','loadCity','dataRef','images','setCachedCities','savedCities','GUIDE_MADE','renew','waiting',body);
  const cleanup=effect(cityId,initial.pack,1,{current:null},{current:null},()=>{},()=>{},value=>photoStatus=value,update=>{data=typeof update==='function'?update(data):update;},()=>promise,dataRef,(...args)=>imageCalls.push(args),()=>{},()=>[],2,renew,false);
  return {get data(){return data;},get photoStatus(){return photoStatus;},dataRef,imageCalls,cleanup,async fail(){reject(Error('Synthetic provider unavailable'));await promise.catch(()=>{});},async succeed(value){resolve(value);await promise;}};
}
test('failed refresh keeps exact retained places, coverage/storage metadata and partial-photo retry state',async()=>{
  const original=cached(),h=harness(original);await h.fail();
  assert.equal(h.data.status,'ready');assert.equal(h.data.error,"Places didn't load.");
  for(const field of ['places','pack','guide','board'])assert.equal(h.data[field],original[field]);
  assert.equal(h.data.pack.persisted,false);assert.equal(h.photoStatus,'partial');assert.equal(h.dataRef.current,h.data);assert.deepEqual(h.imageCalls,[]);
});
test('first load failure cannot promote an empty city or reuse a different city guide',async()=>{
  for(const [initial,id]of [[{id:null,status:'loading'},'geonames-1'],[cached(),'geonames-2']]){
    const h=harness(initial,id);await h.fail();assert.equal(h.data.status,'error');assert.equal(h.data.id,id);assert.equal(h.data.guide,undefined);assert.equal(h.data.places,undefined);
  }
});
test('successful retry clears the refresh error and restores fresh photo status',async()=>{
  const initial={...cached(),error:'Earlier failure'},h=harness(initial);
  const fresh={...cached(),guide:{imagesAt:'2026-11-16T00:00:00Z',imagesPartial:false,coverChecked:true},places:[{id:'new-place'}]};delete fresh.error;delete fresh.status;
  await h.succeed(fresh);assert.equal(h.data.status,'ready');assert.equal(h.data.error,'');assert.equal(h.data.places,fresh.places);assert.equal(h.photoStatus,'ready');
});
test('an older guide is on screen before it has been brought up to date',async()=>{
  let finish;const h=harness(cached(),'geonames-1',()=>new Promise(done=>{finish=done;}));
  await h.succeed({...cached(),guide:{imagesAt:null,areas:[{}]}});await Promise.resolve();
  assert.equal(h.data.status,'ready');assert.deepEqual(h.data.places,[{id:'kept-place'}]);assert.deepEqual(h.imageCalls,[],'photos wait for the new names');
  finish();await new Promise(setImmediate);assert.equal(h.imageCalls.length,1);
});
test('city-switch cleanup ignores stale refresh success and failure',async()=>{
  for(const succeeds of [true,false]){
    const h=harness();h.cleanup();const before=h.data,photo=h.photoStatus;
    if(succeeds)await h.succeed(cached());else await h.fail();
    assert.equal(h.data,before);assert.equal(h.photoStatus,photo);assert.deepEqual(h.imageCalls,[]);
  }
});
test('photo enrichment cannot erase a retained refresh warning',()=>{
  const publish=source.match(/  function publish\(id,guide,persisted\) \{([\s\S]*?)\n  \}/)[1];
  const dataRef={current:{...cached(),error:'Refresh failed'}},idRef={current:'geonames-1'};let data;
  new Function('id','guide','persisted','idRef','dataRef','prepareGuide','setData','setWorldCities','setCachedCities','savedCities',publish)('geonames-1',{},false,idRef,dataRef,()=>({pack:{id:'geonames-1'}}),value=>data=value,()=>{},()=>{},()=>[]);
  assert.equal(data.status,'ready');assert.equal(data.error,'Refresh failed');
});
