import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Execute the actual clock effect against controlled event targets. Native
// browser verification separately checks React's Tonight/Go/Journal rendering.
const source=readFileSync(new URL('../src/tonight/useTonight.js',import.meta.url),'utf8');
const effect=source.match(/useEffect\(\(\) => \{([\s\S]*?)\n  \}, \[\]\);/)[1];
function clockEffect(){
  const document=new EventTarget(),window=new EventTarget(),timers=new Map(),updates=[];
  document.visibilityState='visible';let now=Date.parse('2026-11-15T04:59:00-05:00'),delay;
  class ClockDate extends Date{constructor(...args){super(...(args.length?args:[now]));}}
  const cleanup=new Function('document','window','setInterval','clearInterval','setNow','Date',effect)(document,window,(callback,ms)=>{delay=ms;timers.set(1,callback);return 1;},id=>timers.delete(id),value=>updates.push(value),ClockDate);
  return {document,window,timers,updates,cleanup,get delay(){return delay;},at:value=>now=Date.parse(value)};
}
test('Tonight catches up on visible/focus after five am while ignoring hidden focus',()=>{
  const c=clockEffect();c.at('2026-11-15T05:00:30-05:00');c.document.visibilityState='hidden';
  c.document.dispatchEvent(new Event('visibilitychange'));c.window.dispatchEvent(new Event('focus'));
  assert.equal(c.updates.length,0);
  c.document.visibilityState='visible';c.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(c.updates.at(-1).toISOString(),'2026-11-15T10:00:30.000Z');
  c.at('2026-11-15T05:01:00-05:00');c.window.dispatchEvent(new Event('focus'));
  assert.equal(c.updates.at(-1).toISOString(),'2026-11-15T10:01:00.000Z');c.cleanup();
});
test('Tonight retains its five-minute interval and cleans up both foreground listeners',()=>{
  const c=clockEffect();assert.equal(c.delay,300000);
  c.at('2026-11-15T05:04:00-05:00');c.timers.get(1)();
  assert.equal(c.updates.at(-1).toISOString(),'2026-11-15T10:04:00.000Z');
  c.cleanup();assert.equal(c.timers.size,0);
  c.document.dispatchEvent(new Event('visibilitychange'));c.window.dispatchEvent(new Event('focus'));
  assert.equal(c.updates.length,1,'unmounted clock cannot react to foreground events');
});
