import test from 'node:test';import assert from 'node:assert/strict';import{leaveTime,sheetDragAction}from'../src/sheetGesture.js';
test('sheet swipes expand, collapse, and dismiss without treating taps or horizontal gestures as dismissal',()=>{
 assert.equal(sheetDragAction({dy:120,elapsed:500}),'dismiss');assert.equal(sheetDragAction({dy:50,elapsed:50}),'dismiss');assert.equal(sheetDragAction({dy:120,elapsed:500,expanded:true}),'collapse');assert.equal(sheetDragAction({dy:-80,elapsed:500}),'expand');assert.equal(sheetDragAction({dy:10,elapsed:50}),'stay');assert.equal(sheetDragAction({dx:150,dy:100,elapsed:500}),'stay');
});
test('a sheet let go of goes on at the finger\'s speed, never in one jump and never slower than a press closes it',()=>{
 assert.equal(leaveTime(700),220);assert.equal(leaveTime(700,.4),220);assert.equal(leaveTime(400,4),160);assert.equal(leaveTime(400,9),120);
});
