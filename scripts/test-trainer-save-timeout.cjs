const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/trainer-path-store.js', 'utf8').split('export async function advanceTrainerPath')[1].split('// This run')[0];
let timeout, cleared, callable, read, loaded = null;
const context = vm.createContext({
  auth: { currentUser: { uid: 'player' } }, functions: {}, db: {},
  doc: () => ({}), getDocFromServer: () => read(),
  getLoadedTrainerProfile: () => loaded,
  httpsCallable: (_, name, options) => {
    assert.equal(name, 'trainerPathAction'); assert.equal(options.timeout, 25000);
    return () => callable();
  },
  setTimeout: (fn, ms) => { assert.equal(ms, 25000); timeout = fn; return 1; },
  clearTimeout: () => { cleared = true; },
});
vm.runInContext('async function advanceTrainerPath' + source, context);
(async () => {
  for (const phase of ['callable', 'refresh']) {
    let resolve;
    const stalled = new Promise(r => { resolve = r; });
    callable = () => phase === 'callable' ? stalled : Promise.resolve({ data: { ok: true } });
    read = () => phase === 'refresh' ? stalled : Promise.resolve({ data: () => ({ revision: 2 }) });
    cleared = false;
    const saving = context.advanceTrainerPath('player', { type: 'ack-tier', revision: 1 });
    await Promise.resolve(); await Promise.resolve();
    timeout();
    await assert.rejects(saving, /Retry/);
    assert(cleared);
    resolve(phase === 'callable' ? { data: { ok: true } } : { data: () => ({ revision: 2 }) });
    await Promise.resolve();
  }
  callable = async () => ({ data: { duplicate: true } });
  read = async () => ({ data: () => ({ revision: 2, pending: null }) });
  const result = await context.advanceTrainerPath('player', { type: 'ack-tier', revision: 1 });
  assert.equal(result.pending, null);
  assert.equal(result.revision, 2);
  loaded = { trainerPathState: { revision: 8, stage: 'summary' } };
  read = async () => { throw Error('Unnecessary profile refresh'); };
  callable = async () => ({ data: { ok: true } });
  assert.equal(await context.advanceTrainerPath('player', { type: 'continue', revision: 7 }), loaded, 'Confirmed live revision avoids a second network request');
  loaded = { trainerPathState: { revision: 7, stage: 'reveal' } };
  let reads = 0;
  read = async () => { reads++; return { data: () => ({ trainerPathState: { revision: 8, stage: 'summary' } }) }; };
  assert.equal((await context.advanceTrainerPath('player', { type: 'continue', revision: 7 })).trainerPathState.stage, 'summary');
  assert.equal(reads, 1, 'Stale live state still requires server confirmation');
  callable = async () => ({ data: { duplicate: true, profileRevision: 7 } });
  reads = 0;
  assert.equal(await context.advanceTrainerPath('player', { type: 'sync', revision: 7 }), loaded, 'No-op game-over reconciliation reuses the confirmed matching revision');
  assert.equal(reads, 0, 'No extra profile request for an unchanged end-of-run check');
  loaded = { trainerPathState: { revision: 6 } };
  await context.advanceTrainerPath('player', { type: 'sync', revision: 7 });
  assert.equal(reads, 1, 'An older cached profile is never accepted, even for a no-op');
  loaded = { trainerPathState: { revision: 7 } };
  callable = async () => ({ data: { duplicate: true, profileRevision: 9 } });
  await context.advanceTrainerPath('player', { type: 'sync', revision: 7 });
  assert.equal(reads, 2, 'A stale request cannot treat its old live revision as confirmed');
  callable = async () => ({ data: { duplicate: true } });
  await context.advanceTrainerPath('player', { type: 'sync', revision: 7 });
  assert.equal(reads, 3, 'Older servers retain the safe refresh fallback');
  loaded = { trainerPathState: { revision: 8 } };
  callable = async () => ({ data: { duplicate: true, profileRevision: 10 } });
  let verifiedRead = 0;
  read = async () => { verifiedRead++; return { data: () => ({ trainerPathState: { revision: 10 } }) }; };
  assert.equal((await context.advanceTrainerPath('player', { type: 'pick', revision: 7 })).trainerPathState.revision, 10);
  assert.equal(verifiedRead, 1, 'A newer-than-request listener is still stale if the server reports a later revision');
  callable = async () => ({ data: { duplicate: true } });
  await context.advanceTrainerPath('player', { type: 'pick', revision: 7 });
  assert.equal(verifiedRead, 2, 'Older deployed servers require a fresh read after a duplicate acknowledgement');
  callable = async () => { throw Error('Save failed'); };
  loaded = { trainerPathState: { revision: 8 } };
  await assert.rejects(context.advanceTrainerPath('player', { type: 'pick', revision: 7 }), /Save failed/, 'A live update never hides a failed save');
  loaded = { totalXP: 1234, trainerPathState: { revision: 20, pendingClassCompletions: ['all'] } };
  const committed = { revision: 21, pendingClassCompletions: [], legendaryAvailableBreedIds: ['azawakh'] };
  callable = async () => ({ data: { ok: true, previousProfileRevision: 20, profileRevision: 21, trainerPathState: committed } });
  read = async () => { throw Error('Second network request should not be needed'); };
  const acknowledged = await context.advanceTrainerPath('player', { type: 'ack-class-completion', revision: 20 });
  assert.equal(acknowledged.trainerPathState, committed);
  assert.equal(acknowledged.totalXP, 1234);
  assert.deepEqual(loaded.trainerPathState.pendingClassCompletions, ['all'], 'Cached profile is not mutated');
  loaded = { trainerPathState: { revision: 19 } };
  let fallbackReads = 0;
  read = async () => { fallbackReads++; return { data: () => ({ trainerPathState: committed }) }; };
  await context.advanceTrainerPath('player', { type: 'ack-class-completion', revision: 20 });
  assert.equal(fallbackReads, 1, 'An out-of-date base requires a fresh profile');
  callable = async () => ({ data: { ok: true } });
  loaded = { trainerPathState: { revision: 20 } };
  await context.advanceTrainerPath('player', { type: 'ack-class-completion', revision: 20 });
  assert.equal(fallbackReads, 2, 'Older deployments retain the safe refresh path');
  console.log('PASS: callable and refresh timeouts, late completion, and committed-action retry.');
})().catch(error => { console.error(error); process.exitCode = 1; });
