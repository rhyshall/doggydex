const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/(tabs)/index.jsx', 'utf8');
const countContext = {};
vm.runInNewContext(source.slice(source.indexOf('function getProfileDiscoveryCount('), source.indexOf('export default function HomeScreen')), countContext);
const catalog = ['a', 'b', 'c'].map(breedId => ({ breedId }));
assert.equal(countContext.getProfileDiscoveryCount({ onboarding: { firstDiscoveryVersion: 3 }, ownedBreedIds: ['a', 'b', 'a', 'retired'] }, catalog), 2, 'Profile supplies the count before collection loads, without duplicates or non-catalog breeds');
assert.equal(countContext.getProfileDiscoveryCount({ onboarding: { firstDiscoveryVersion: 3 }, ownedBreedIds: [] }, catalog), 0, 'Known empty ownership is immediately ready');
assert.equal(countContext.getProfileDiscoveryCount({ ownedBreedIds: ['a'] }, catalog), null, 'Legacy partial ownership still waits for records');
assert.equal(countContext.getProfileDiscoveryCount(null, catalog), null);
const start = source.indexOf('  // Home can remain mounted throughout onboarding.');
const end = source.indexOf('  function handleOpenQuiz()', start);
let cleanup, next, stopped = false, progress = [], ready = null;
const auth = { currentUser: { uid: 'trainer' } };
vm.runInNewContext(source.slice(start, end), {
  account: { user: { uid: 'trainer' } }, auth, db: {}, console,
  useCallback: callback => callback,
  useEffect: callback => { cleanup = callback(); },
  collection: (_db, ...path) => { assert.equal(path.join('/'), 'users/trainer/breedProgress'); return {}; },
  onSnapshot: (_ref, options, callback) => { assert(options.includeMetadataChanges); next = callback; return () => { stopped = true; }; },
  setBreedProgress: value => { progress = value; },
  setCollectionReadyUid: value => { ready = value; },
});
function snapshot(count, fromCache) {
  return { empty: count === 0, metadata: { fromCache }, docs: Array.from({ length: count }, (_, i) => ({ id: 'breed-' + i, data: () => ({ discovered: true, unlockedCoats: [i] }) })) };
}
next(snapshot(0, true));
assert.equal(ready, null, 'Empty cache does not display zero discoveries');
next(snapshot(7, false));
assert.equal(progress.length, 7, 'Committed onboarding discoveries update Home');
assert.equal(ready, 'trainer');
next(snapshot(8, false));
assert.equal(progress.length, 8, 'Subsequent discoveries update without navigating');
auth.currentUser = { uid: 'other' };
next(snapshot(2, false));
assert.equal(progress.length, 8, 'Ignore old account callbacks');
auth.currentUser = { uid: 'trainer' };
cleanup();
assert(stopped);
next(snapshot(0, false));
assert.equal(progress.length, 8, 'Ignore callbacks after blur/unmount');
assert(!source.includes('setBreedProgress(storedBreedProgress)'));
assert(!source.includes('setBreedProgress(refreshedBreedProgress)'));
console.log('PASS: empty cache, seven onboarding discoveries, live updates, single count writer, account changes, cleanup.');
