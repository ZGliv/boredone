import { VERSION, MAX_RECORDS, validateOuting, checkCapacity } from './model.js';

// Only the app's existing JSON record format is eligible for replacement.
// Do not stringify unfamiliar structured-clone data into a lossy "original".
export function exactJournalJSON(value) {
  const seen = new Set();
  function visit(v, depth = 0) {
    if (depth > 100) throw Error('Journal data is too deeply nested. Nothing changed.');
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
    if (typeof v === 'number' && Number.isFinite(v) && !Object.is(v, -0)) return;
    if (!v || typeof v !== 'object' || seen.has(v) || Object.getOwnPropertySymbols(v).length ||
      (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null))
      throw Error('This journal cannot be safely copied here. Nothing changed.');
    seen.add(v);
    const keys = Object.keys(v);
    if (Array.isArray(v) && (keys.length !== v.length || keys.some((key, i) => key !== String(i))))
      throw Error('This journal cannot be safely copied here. Nothing changed.');
    for (const key of keys) visit(v[key], depth + 1);
    // Repeated references are structured data, not a lossless JSON tree.
  }
  visit(value);
  return JSON.stringify(value);
}

export function validateLibraryRecord(data) {
  if (data?.version !== VERSION) {
    const error = Error('This journal uses an unsupported format. Open it with the app version that saved it. Nothing changed.');
    error.code = 'UNSUPPORTED_JOURNAL';
    throw error;
  }
  try {
    if (!Array.isArray(data.outings) || data.outings.length > MAX_RECORDS || !Number.isInteger(data.revision)) throw Error();
    data.outings.forEach(validateOuting);
    checkCapacity(data.outings);
  } catch {
    const error = Error('Your journal could not be read. Open Settings to recover from a backup.');
    error.code = 'DAMAGED_JOURNAL';
    try { error.recovery = { original: data, fingerprint: exactJournalJSON(data) }; }
    catch (unsafe) { error.message = unsafe.message; }
    throw error;
  }
  return data;
}

export function assertRecoveryTarget(current, expected) {
  if (!current || !expected || exactJournalJSON(expected.original) !== expected.fingerprint || exactJournalJSON(current) !== expected.fingerprint)
    throw Error('The journal changed. Reload before choosing a backup again. Nothing changed.');
  try { validateLibraryRecord(current); }
  catch (error) {
    if (error.code === 'DAMAGED_JOURNAL' && error.recovery) return;
    throw error;
  }
  throw Error('The journal is readable now. Reload to use the normal backup import. Nothing changed.');
}
