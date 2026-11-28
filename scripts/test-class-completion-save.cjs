const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('functions/index.js', 'utf8');
const handler = source.slice(source.indexOf('exports.trainerPathAction ='), source.indexOf('exports.deleteTrainerData ='));
let profile, reads, writes, activeChecks, deleting = false;
const context = vm.createContext({
  exports: {}, functions: { https: { onCall: fn => fn } },
  uidFor: context => { if (!context.auth) throw Error('unauthenticated'); return context.auth.uid; },
  fail: message => { throw Error(message); },
  catalog: () => assert.fail('Acknowledgment must not load any catalogs'),
  assertActiveAccount: async (_, uid) => { assert.equal(uid, 'player'); activeChecks++; if (deleting) throw Error('deleting'); },
  db: {
    doc: path => { assert.equal(path, 'users/player'); return path; },
    runTransaction: async fn => {
      let patch;
      const result = await fn({
        get: async path => { assert.equal(path, 'users/player', 'No breed collection scan'); reads++; return { data: () => profile }; },
        update: (path, next) => { assert.equal(path, 'users/player'); patch = next; },
      });
      if (patch) { writes++; profile = { ...profile, ...patch }; }
      return result;
    },
  },
});
vm.runInContext(handler, context);
const save = trainerClass => context.exports.trainerPathAction({ type: 'ack-class-completion', trainerClass }, { auth: { uid: 'player' } });

(async () => {
  for (const trainerClass of ['companion', 'sleuth', 'adventurer', 'all']) {
    reads = writes = activeChecks = 0;
    profile = { onboarding: { firstDiscoveryVersion: 3 }, totalXP: 1234,
      trainerPathState: { revision: 10, pendingClassCompletions: [trainerClass, 'another'], legendaryAvailableBreedIds: ['secret'], processedTiers: [1, 2] } };
    const result = await save(trainerClass);
    assert.equal(result.ok, true);
    assert.equal(result.previousProfileRevision, 10);
    assert.equal(result.profileRevision, 11);
    assert.equal(result.trainerPathState, profile.trainerPathState);
    assert.equal(reads, 1); assert.equal(writes, 1); assert.equal(activeChecks, 1);
    assert.equal(profile.trainerPathState.revision, 11);
    assert.deepEqual(Array.from(profile.trainerPathState.pendingClassCompletions), ['another']);
    assert.equal(profile.totalXP, 1234);
    assert.deepEqual(profile.trainerPathState.legendaryAvailableBreedIds, ['secret']);
    assert.deepEqual(profile.trainerPathState.processedTiers, [1, 2]);
    const retry = await save(trainerClass);
    assert.equal(retry.duplicate, true); assert.equal(retry.profileRevision, 11);
    assert.equal(writes, 1, 'Retries never acknowledge twice');
  }
  profile.trainerPathState.pendingClassCompletions = ['adventurer', 'all'];
  const availableBefore = profile.trainerPathState.legendaryAvailableBreedIds;
  await save('all');
  assert.equal(profile.trainerPathState.pendingClassCompletions.length, 0, 'Overall acknowledgement also clears legacy simultaneous class announcements');
  assert.deepEqual(profile.trainerPathState.legendaryAvailableBreedIds, availableBefore);
  assert.equal((await save('adventurer')).duplicate, true);
  deleting = true;
  await assert.rejects(save('another'), /deleting/);
  deleting = false;
  profile.onboarding.firstDiscoveryVersion = 2;
  await assert.rejects(save('another'), /Choose the new Trainer Paths/);
  await assert.rejects(context.exports.trainerPathAction({ type: 'ack-class-completion' }, {}), /unauthenticated/);
  console.log('PASS: all class acknowledgments use one profile read, no catalogs/collection scan, preserve unlocks, and retain retry/account guards.');
})().catch(error => { console.error(error); process.exitCode = 1; });
