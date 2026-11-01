const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/quiz-player-data.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export async function', 'async function');
let cached, saved, reads, collectionReads, fail, onRead;
const auth = { currentUser: { uid: 'player' } };
const c = vm.createContext({ auth, db: {},
  getLoadedTrainerProfile: () => cached,
  doc: (_, ...path) => path.join('/'), collection: (_, ...path) => path.join('/'),
  getDoc: async () => { reads++; if (fail) throw Error('offline'); onRead?.(); return { data: () => saved }; },
  getDocs: async () => { collectionReads++; if (fail) throw Error('offline'); return { docs: [{ id: 'beagle', data: () => ({ discovered: true }) }] }; },
});
vm.runInContext(source, c);
function reset(profile) { cached = profile; saved = profile; reads = collectionReads = 0; fail = false; onRead = null; auth.currentUser = { uid: 'player' }; }
async function main() {
  reset({ onboarding: { firstDiscoveryVersion: 3 }, ownedBreedIds: ['beagle'], preservedQuizBreedIds: ['pug'], totalXP: 100 });
  const ready = await c.loadQuizPlayerData('player', true);
  assert.equal(ready.profile, cached);
  assert.equal(reads + collectionReads, 0, 'A loaded V3 player requires zero redundant profile/collection requests');
  assert.equal(ready.profile.preservedQuizBreedIds[0], 'pug');
  cached = null;
  await c.loadQuizPlayerData('player', true);
  assert.equal(reads, 1); assert.equal(collectionReads, 0);
  reset({ onboarding: { firstDiscoveryVersion: 3 } });
  const incomplete = await c.loadQuizPlayerData('player', true);
  assert.equal(collectionReads, 1, 'Older V3 profiles missing ownership still read actual discoveries');
  assert.equal(incomplete.records[0].id, 'beagle');
  reset({ onboarding: { firstDiscoveryVersion: 2 }, ownedBreedIds: [] });
  await c.loadQuizPlayerData('player', false); assert.equal(collectionReads, 1);
  reset(null); fail = true;
  await assert.rejects(c.loadQuizPlayerData('player', true), /offline/);
  reset(null); saved = { onboarding: { firstDiscoveryVersion: 3 }, ownedBreedIds: [] };
  onRead = () => { auth.currentUser = { uid: 'other' }; };
  await assert.rejects(c.loadQuizPlayerData('player', true), /Account changed/);
  reset(null); await c.loadQuizPlayerData(null, false); assert.equal(reads + collectionReads, 0);
  console.log('PASS: zero redundant V3 startup reads, uncached/legacy fallbacks, preserved ownership, network failure and account-switch protection.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
