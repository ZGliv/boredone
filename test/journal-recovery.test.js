import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOuting } from '../src/model.js';
import { exactJournalJSON, validateLibraryRecord, assertRecoveryTarget } from '../src/journalRecovery.js';
const outing = () => makeOuting({ id: 'fixture-park', name: 'Recovery fixture park', lat: 40.2787, lng: -80.066 });
const damaged = () => ({ version: 1, revision: 7, outings: [outing(), { ...outing(), status: 'broken' }] });
function snapshot(value) { try { validateLibraryRecord(value); } catch (e) { return e.recovery; } }

test('only damaged supported JSON records carry a recovery snapshot; valid and newer records do not', () => {
  const raw = damaged(), recovery = snapshot(raw);
  assert.deepEqual(recovery.original, raw);
  assert.equal(recovery.fingerprint, JSON.stringify(raw));
  assert.equal(snapshot({ version: 1, revision: 7, outings: [outing()] }), undefined);
  assert.throws(() => validateLibraryRecord({ ...raw, version: 2 }), e => e.code === 'UNSUPPORTED_JOURNAL' && !e.recovery);
  assert.throws(() => validateLibraryRecord({ ...raw, revision: new Date() }), e => e.code === 'DAMAGED_JOURNAL' && !e.recovery && /safely copied/.test(e.message));
});

test('exact comparison rejects same-revision changes, now-valid journals and altered confirmation snapshots', () => {
  const raw = damaged(), expected = snapshot(raw);
  assert.doesNotThrow(() => assertRecoveryTarget(structuredClone(raw), expected));
  assert.throws(() => assertRecoveryTarget({ ...raw, extra: 'another tab' }, expected), /changed/);
  assert.throws(() => assertRecoveryTarget({ ...raw, outings: [raw.outings[0]] }, expected), /changed/);
  assert.throws(() => assertRecoveryTarget(raw, { ...expected, fingerprint: 'other' }), /changed/);
  const valid = { version: 1, revision: 7, outings: [outing()] };
  assert.throws(() => assertRecoveryTarget(valid, { original: valid, fingerprint: exactJournalJSON(valid) }), /readable now/);
});

test('unusual structured data cannot be converted into a misleading JSON original', () => {
  const cycle = {}; cycle.self = cycle;
  const shared = { value: 1 };
  for (const raw of [cycle, [shared, shared], { n: NaN }, { n: Infinity }, { n: -0 }, { n: undefined }, { n: 1n }, { n: new Date() }, { n: new Uint8Array([1]) }, [ , 1]])
    assert.throws(() => exactJournalJSON(raw));
});

// Small transactional fixture: staged writes become visible only on complete.
// Browser checks separately exercise the native IndexedDB implementation.
function idbFixture(initial) {
  const state = new Map(Object.entries(initial));
  const control = { state, failAdd: false, abortPut: false, unavailable: false, transactions: 0 };
  const clone = value => value === undefined ? undefined : structuredClone(value);
  const db = { transaction(_name, mode) {
    control.transactions++;
    const staged = new Map(state); let pending = 0, stopped = false;
    const tx = { error: null, abort() { if (stopped) return; stopped = true; queueMicrotask(() => tx.onabort?.()); }, objectStore() { return store; } };
    function request(action) {
      const req = {}; pending++;
      queueMicrotask(() => {
        if (stopped) return;
        try { req.result = action(); req.onsuccess?.(); }
        catch (e) { tx.error = e; req.error = e; req.onerror?.(); tx.abort(); }
        pending--;
        if (!pending && !stopped) queueMicrotask(() => {
          if (pending || stopped) return; stopped = true;
          if (mode === 'readwrite') { state.clear(); for (const [k, v] of staged) state.set(k, v); }
          tx.oncomplete?.();
        });
      });
      return req;
    }
    const store = {
      get: key => request(() => clone(staged.get(key))),
      getAllKeys: () => request(() => [...staged.keys()].sort()),
      getAll: () => request(() => [...staged.keys()].sort().map(k => clone(staged.get(k)))),
      delete: key => request(() => { staged.delete(key); }),
      add: (value, key) => request(() => { if (control.failAdd) throw new DOMException('fixture quota', 'QuotaExceededError'); if (staged.has(key)) throw Error('collision'); staged.set(key, clone(value)); }),
      put: (value, key) => request(() => { staged.set(key, clone(value)); if (control.abortPut) { tx.error = new DOMException('fixture abort', 'AbortError'); tx.abort(); } }),
      openCursor: () => request(() => { const key = [...staged.keys()].filter(k => k.startsWith('recovery:')).sort().at(-1); return key ? { value: clone(staged.get(key)) } : null; }),
    };
    return tx;
  }, close() {} };
  control.open = () => { const req = {}; queueMicrotask(() => { if (control.unavailable) req.onerror?.(); else { req.result = db; req.onsuccess?.(); } }); return req; };
  return control;
}
let moduleId = 0;
async function storageFixture(initial) {
  const fixture = idbFixture(initial);
  globalThis.indexedDB = { open: fixture.open };
  globalThis.IDBKeyRange = { bound: (lower, upper) => ({ lower, upper }) };
  const storage = await import(`../src/storage.js?recovery-test=${++moduleId}`);
  return { ...fixture, storage, control: fixture };
}

test('native-storage adapter preserves full original and drafts atomically, installs validated backup and retains it across ordinary saves', async () => {
  const raw = damaged(), draft = { fixture: 'unchanged draft' };
  const f = await storageFixture({ current: raw, 'draft:keep': draft });
  await assert.rejects(f.storage.readLibrary, e => e.code === 'DAMAGED_JOURNAL' && !!e.recovery);
  const incoming = [outing()], result = await f.storage.restoreDamagedLibrary(incoming, snapshot(raw));
  assert.equal(result.library.revision, 8);
  assert.deepEqual((await f.storage.readLibrary()).outings, incoming);
  assert.deepEqual((await f.storage.readRetainedOriginal()).original, raw);
  assert.deepEqual(f.state.get('draft:keep'), draft);
  await f.storage.writeLibrary(incoming, 8);
  assert.deepEqual((await f.storage.readRetainedOriginal()).original, raw);
  assert.equal([...f.state.keys()].filter(k => k.startsWith('recovery:')).length, 1);
});

test('retention quota and replacement abort roll back both writes and remain retryable', async () => {
  for (const failure of ['failAdd', 'abortPut']) {
    const raw = damaged(), f = await storageFixture({ current: raw }); f.control[failure] = true;
    await assert.rejects(() => f.storage.restoreDamagedLibrary([outing()], snapshot(raw)), /Nothing changed/);
    assert.deepEqual([...f.state], [['current', raw]]);
    f.control[failure] = false;
    await f.storage.restoreDamagedLibrary([outing()], snapshot(raw));
    assert.deepEqual((await f.storage.readRetainedOriginal()).original, raw);
  }
});

test('changed original, unsupported format, invalid backup and unavailable storage never replace data', async () => {
  const raw = damaged(), f = await storageFixture({ current: { ...raw, revision: 8 } });
  await assert.rejects(() => f.storage.restoreDamagedLibrary([outing()], snapshot(raw)), /changed/);
  await assert.rejects(() => f.storage.restoreDamagedLibrary([{ invalid: true }], snapshot(raw)));
  assert.deepEqual([...f.state], [['current', { ...raw, revision: 8 }]]);
  const newer = await storageFixture({ current: { ...raw, version: 2 } });
  await assert.rejects(newer.storage.readLibrary, e => e.code === 'UNSUPPORTED_JOURNAL' && !e.recovery);
  const blocked = await storageFixture({ current: raw }); blocked.control.unavailable = true;
  await assert.rejects(blocked.storage.readLibrary, e => !e.recovery && !e.code);
  assert.deepEqual([...blocked.state], [['current', raw]]);
});


test('explicit device erase atomically removes outings, drafts and originals but no unrelated keys', async () => {
  const current = { version: 1, revision: 9, outings: [outing()] };
  const f = await storageFixture({ current, 'draft:keep': { note: 'draft' }, 'recovery:old': { original: damaged() }, unrelated: { keep: true } });
  const expected = await f.storage.prepareDeviceErase();
  const result = await f.storage.eraseDeviceJournal(expected);
  assert.equal(result.revision, 10); assert.deepEqual(result.outings, []);
  assert.deepEqual([...f.state.keys()].sort(), ['current', 'unrelated']);
  assert.deepEqual(f.state.get('unrelated'), { keep: true });
});

test('a visit left after one change, as written now or by an older version, can be erased too', async () => {
  const current = { version: 1, revision: 9, outings: [outing()] }, savedAt = '2026-12-01T10:00:00.000Z';
  const draft = { version: 1, id: 'one', isNew: true, originalStamp: savedAt, savedAt, previousSavedAt: undefined, outing: outing() };
  const f = await storageFixture({ current, 'draft:old': { ...draft, id: 'old' } });
  await f.storage.writeDraft(draft);
  assert.ok(!('previousSavedAt' in f.state.get('draft:one')));
  await f.storage.writeDraft({ ...draft, savedAt: '2026-12-01T10:00:01.000Z', previousSavedAt: savedAt });
  await assert.rejects(() => f.storage.writeDraft({ ...draft, previousSavedAt: savedAt }), /another tab/);
  await f.storage.eraseDeviceJournal(await f.storage.prepareDeviceErase());
  assert.deepEqual([...f.state.keys()], ['current']);
});

test('device erase refuses concurrent new originals or draft edits and abort leaves every record intact', async () => {
  const current = { version: 1, revision: 9, outings: [outing()] };
  for (const changed of ['new-original', 'draft-edit', 'abort']) {
    const f = await storageFixture({ current, 'draft:keep': { note: 'draft' }, 'recovery:old': { original: damaged() } });
    const expected = await f.storage.prepareDeviceErase();
    if (changed === 'new-original') f.state.set('recovery:new', { original: damaged() });
    if (changed === 'draft-edit') f.state.set('draft:keep', { note: 'edited elsewhere' });
    if (changed === 'abort') f.control.abortPut = true;
    const before = structuredClone([...f.state]);
    await assert.rejects(() => f.storage.eraseDeviceJournal(expected), /Nothing changed/);
    assert.deepEqual([...f.state], before);
  }
});
