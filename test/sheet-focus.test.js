import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Execute the real Sheet keyboard effect against controlled DOM targets.
// Native browser checks separately verify actual Tab order and focus return.
const source=readFileSync(new URL('../src/ui/Sheet.jsx',import.meta.url),'utf8');
const effect=source.match(/useEffect\(\(\) => \{\n    const self = sheet.current;([\s\S]*?)\n  \}, \[modal, canDismiss\]\);/)[1];
function setup({modal=true}={}){
 const document=new EventTarget(),open=[],first={focus(){document.activeElement=this;},getClientRects:()=>[{}]},last={focus(){document.activeElement=this;},getClientRects:()=>[{}]},hidden={getClientRects:()=>[]};
 const sheet={current:{querySelectorAll:()=>[first,hidden,last]}};let closed=0;
 const cleanup=new Function('sheet','open','document','modal','close','FOCUSABLE',`const self=sheet.current;${effect}`)(sheet,open,document,modal,()=>closed++,'button');
 const key=(value,shiftKey=false)=>{const event=new Event('keydown',{cancelable:true});Object.assign(event,{key:value,shiftKey});document.dispatchEvent(event);return event.defaultPrevented;};
 return {document,open,first,last,sheet,key,cleanup,get closed(){return closed;}};
}
test('modal Sheet contains forward and reverse Tab from its initial root or outside focus',()=>{
 const h=setup();
 for(const initial of [h.sheet.current,{},null]){
  h.document.activeElement=initial;assert.equal(h.key('Tab',true),true);assert.equal(h.document.activeElement,h.last);
  h.document.activeElement=initial;assert.equal(h.key('Tab'),true);assert.equal(h.document.activeElement,h.first);
 }
 h.cleanup();
});
test('Sheet retains existing edge wraps, topmost ownership, nonmodal behavior and cleanup',()=>{
 const h=setup();h.document.activeElement=h.first;assert.equal(h.key('Tab',true),true);assert.equal(h.document.activeElement,h.last);
 assert.equal(h.key('Tab'),true);assert.equal(h.document.activeElement,h.first);
 assert.equal(h.key('Tab'),false,'normal forward movement remains native');
 h.open.push({});h.document.activeElement=h.sheet.current;assert.equal(h.key('Tab',true),false);h.key('Escape');assert.equal(h.closed,0);
 h.open.pop();h.key('Escape');assert.equal(h.closed,1);h.cleanup();assert.equal(h.open.length,0);h.key('Escape');assert.equal(h.closed,1);
 const nonmodal=setup({modal:false});nonmodal.document.activeElement=nonmodal.sheet.current;assert.equal(nonmodal.key('Tab',true),false);nonmodal.cleanup();
});
