import test from 'node:test';
import assert from 'node:assert/strict';

// A history that, like a browser's, goes back a moment after it is asked to.
const window=new EventTarget(),entries=[{state:null,page:'you'},{state:null,page:'settings'}];let at=1;
const move=n=>setTimeout(()=>{if(!entries[at+n])return;at+=n;window.dispatchEvent(new Event('popstate'));},2);
globalThis.window=window;
globalThis.history={get state(){return entries[at].state;},go:move,
  pushState(state){entries.splice(++at,Infinity,{state,page:entries[at-1].page});},
  replaceState(state){entries[at]={...entries[at],state};}};
const {openStep,leaveSteps}=await import('../src/ui/useBackStep.js');
const rest=()=>new Promise(r=>setTimeout(r,30));
const press=async n=>{move(n);await rest();};
// Something open: Back takes it away the way its own word would.
function thing(log,name,can=()=>true){
  const gone=openStep(()=>{if(!can())return false;log.push(name);});
  return gone;
}
const start=async()=>{await rest();assert.equal(at,1);assert.equal(history.state?.layer||0,0);};

test('Back closes only the top thing, and the page is left once nothing is open',async()=>{
  await start();const log=[];
  thing(log,'sheet');await rest();thing(log,'question');await rest();
  assert.equal(at,3);
  await press(-1);assert.deepEqual(log,['question']);assert.equal(entries[at].page,'settings');
  await press(-1);assert.deepEqual(log,['question','sheet']);assert.equal(at,1);
  await press(-1);assert.equal(entries[at].page,'you');await press(1);
});
test('closing by its own word gives the step up, both at once too',async()=>{
  await start();const log=[],visit=thing(log,'visit');await rest();const question=thing(log,'question');await rest();
  question();visit();await rest();
  assert.equal(at,1);assert.deepEqual(log,[]);
});
test('one closing as another opens hands its step on',async()=>{
  await start();const log=[],add=thing(log,'add');await rest();
  add();thing(log,'is this it');await rest();
  assert.equal(at,2);await press(-1);assert.deepEqual(log,['is this it']);assert.equal(at,1);
});
test('Forward onto a step nothing stands on goes back off it',async()=>{
  await start();const log=[];thing(log,'sheet');await rest();await press(-1);
  await press(1);assert.equal(at,1);assert.deepEqual(log,['sheet']);
});
test('what cannot close yet stays, with its step',async()=>{
  await start();const log=[];let busy=true;const gone=thing(log,'saving',()=>!busy);await rest();
  await press(-1);assert.deepEqual(log,[]);assert.equal(at,2);
  busy=false;await press(-1);assert.deepEqual(log,['saving']);assert.equal(at,1);gone();
});
test('leaving for a page closes everything first, then goes, with no steps between',async()=>{
  await start();const log=[];thing(log,'tonight');await rest();thing(log,'form');await rest();
  leaveSteps(()=>{history.pushState(null);entries[at].page='map';log.push('gone');});await rest();
  assert.deepEqual(log,['form','tonight','gone']);assert.equal(at,2);
  await press(-1);assert.equal(entries[at].page,'settings');assert.equal(at,1);
  leaveSteps(()=>log.push('at once'));assert.equal(log.at(-1),'at once');
});
test('a jump back over several steps closes all it passes',async()=>{
  await start();const log=[];thing(log,'visit');await rest();thing(log,'photo');await rest();
  await press(-3);assert.deepEqual(log,['photo','visit']);assert.equal(entries[at].page,'you');await press(1);
});
