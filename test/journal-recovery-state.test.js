import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// Exercise the real hook's asynchronous state transitions with inert React
// lifecycle bindings. Native UI/IndexedDB is separately exercised in-browser.
async function harness(store) {
  const state = []; let cursor = 0;
  globalThis.__recoveryStateHooks = {
    useState(initial) { const i = cursor++; if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial; return [state[i], v => state[i] = typeof v === 'function' ? v(state[i]) : v]; },
    useRef(initial) { const i = cursor++; return state[i] ??= { current: initial }; }, useEffect() {},
  };
  let source = await readFile(new URL('../src/app/useJournal.js', import.meta.url), 'utf8');
  source = source.replace('import { useEffect, useRef, useState } from "react";', 'const {useEffect,useRef,useState}=globalThis.__recoveryStateHooks;')
    .replace('"../model"', JSON.stringify(new URL('../src/model.js', import.meta.url).href));
  const { default: useJournal } = await import('data:text/javascript;base64,' + Buffer.from(source + `\n// ${Math.random()}`).toString('base64'));
  return () => { cursor = 0; return useJournal(store, null); };
}
const library = (revision, id) => ({ version: 1, revision, outings: [{ id }] });

test('a valid recovery in another tab can replace an earlier higher local revision', async () => {
  let current = library(8, 'prior'); const render = await harness({ read: async () => current });
  await render().load(); assert.equal(render().library.revision, 8);
  current = library(1, 'restored'); await render().load();
  assert.equal(render().library.outings[0].id, 'restored'); assert.equal(render().ready, true);
});

test('late pre-save and pre-recovery reads cannot replace a successfully committed journal', async () => {
  for (const operation of ['commit', 'recover']) {
    let resolveRead; const store = { read: () => new Promise(resolve => { resolveRead = resolve; }), save: async () => library(9, 'saved'), restoreDamaged: async () => ({ library: library(1, 'restored'), retained: { original: 'fixture' } }) };
    const render = await harness(store), loading = render().load();
    await (operation === 'commit' ? render().commit([]) : render().recover([], {}));
    resolveRead(library(8, 'stale')); await loading;
    assert.equal(render().library.outings[0].id, operation === 'commit' ? 'saved' : 'restored');
  }
});

test('failed recovery leaves damaged state noneditable and retryable', async () => {
  const recovery = { original: 'fixture', fingerprint: 'fixture' }, error = Object.assign(Error('damaged'), { code: 'DAMAGED_JOURNAL', recovery });
  const render = await harness({ read: async () => { throw error; }, restoreDamaged: async () => { throw Error('quota'); } });
  await render().load(); await assert.rejects(() => render().recover([], recovery), /quota/);
  assert.equal(render().ready, false); assert.equal(render().canEdit, false); assert.equal(render().recovery, recovery);
});
