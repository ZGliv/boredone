import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// Separate processes make these real local-zone Date operations independent of
// the machine timezone and other tests. No journal or browser storage is used.
function dates(zone, instants) {
  const model=new URL('../src/model.js',import.meta.url).href;
  const tonight=new URL('../src/tonight/tonightModel.js',import.meta.url).href;
  const pile=new URL('../src/pile/pile.js',import.meta.url).href;
  const code=`import {nightDate} from ${JSON.stringify(model)};
    import {sessionDate,tonightEnd,planFromPick} from ${JSON.stringify(tonight)};
    import {tonightDate} from ${JSON.stringify(pile)};
    const place={id:'date-fixture',name:'Synthetic date fixture',category:'cafe',lat:40.44,lng:-79.99};
    console.log(JSON.stringify(${JSON.stringify(instants)}.map(instant=>{
      const now=new Date(instant),before=now.getTime();
      return {night:nightDate(now),tonight:sessionDate(now),pile:tonightDate(now),
        plan:planFromPick({kind:'place',place},{now}).planDate,
        endHour:tonightEnd(now).getHours(),unchanged:now.getTime()===before};
    })));`;
  return JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',code],{env:{...process.env,TZ:zone},encoding:'utf8'}));
}
function check(zone, cases) {
  const result=dates(zone,cases.map(([instant])=>instant));
  result.forEach((row,index)=>assert.deepEqual(row,{night:cases[index][1],tonight:cases[index][1],pile:cases[index][1],plan:cases[index][1],endHour:5,unchanged:true},`${zone} ${cases[index][0]}`));
}
test('spring-forward keeps the local five-am cutoff for Tonight, Go plans and Journal/Pile',()=>{
  check('America/New_York',[
    ['2026-03-08T01:30:00-05:00','2026-03-07'],
    ['2026-03-08T04:59:59-04:00','2026-03-07'],
    ['2026-03-08T05:00:00-04:00','2026-03-08'],
    ['2026-03-08T05:30:00-04:00','2026-03-08'],
  ]);
});
test('fall-back does not begin the next night early or alter repeated-hour dates',()=>{
  check('America/New_York',[
    ['2026-11-01T01:30:00-04:00','2026-10-31'],
    ['2026-11-01T01:30:00-05:00','2026-10-31'],
    ['2026-11-01T04:30:00-05:00','2026-10-31'],
    ['2026-11-01T04:59:59-05:00','2026-10-31'],
    ['2026-11-01T05:00:00-05:00','2026-11-01'],
  ]);
});
test('ordinary midnight, five-am boundary and year rollover stay local in positive and negative zones',()=>{
  for(const [zone,offset] of [['America/New_York','-05:00'],['Asia/Tokyo','+09:00'],['UTC','Z']])check(zone,[
    [`2027-01-01T00:00:00${offset}`,'2026-12-31'],
    [`2027-01-01T04:59:59${offset}`,'2026-12-31'],
    [`2027-01-01T05:00:00${offset}`,'2027-01-01'],
    [`2027-01-01T23:59:59${offset}`,'2027-01-01'],
  ]);
});
