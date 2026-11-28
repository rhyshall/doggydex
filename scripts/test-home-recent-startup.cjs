const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/(tabs)/index.jsx', 'utf8');
const dogBreedsData = require('../data/dog-breeds.json');
const context = vm.createContext({ dogBreedsData, getLocalImgAsset: file => file });
vm.runInContext(source.slice(source.indexOf('function buildRecentDiscoveryCatalog('), source.indexOf('function getBalancedRankLabel(')), context);
const catalog = vm.runInContext('BUNDLED_RECENT_DISCOVERY_CATALOG', context);
const coats = dogBreedsData.breeds[0].coats.slice(0, 4);
const history = coats.map(coat => ({ coatId: coat.coat_id }));
const remoteCatalog = context.buildRecentDiscoveryCatalog(
  { docs: [{ id: dogBreedsData.breeds[0].breed_id, data: () => dogBreedsData.breeds[0] }] },
  { docs: coats.map(coat => ({ id: 'remote-' + coat.coat_id, data: () => coat })) },
);
for (const coat of coats) {
  assert.equal(catalog.get(String(coat.coat_id)).coatId, remoteCatalog.get(String(coat.coat_id)).coatId,
    'Catalog refresh retains the same photo key instead of remounting it');
}
let recent = [];
Object.assign(context, {
  account: { user: { uid: 'one' }, profile: { recentlyUnlockedCoats: history } },
  auth: { currentUser: { uid: 'one' } }, collectionReadyUid: null,
  breedProgress: [], recentCatalog: catalog,
  recentDiscoveryFreshUid: { current: null },
  AsyncStorage: { setItem: async () => {} },
  useEffect: fn => fn(), setRecentDiscoveries: value => { recent = value; },
});
// Handle both Windows and Unix working-tree line endings.
const normalized = source.replace(/\r\n/g, '\n');
const effectStart = normalized.indexOf('  useEffect(() => {\n    if (!account.profile');
const effect = normalized.slice(effectStart, normalized.indexOf('  // Home can remain mounted', effectStart));
vm.runInContext(effect, context);
assert.equal(recent.length, 4, 'Recent coats resolve before any collection snapshot or catalog request');
assert.deepEqual(Array.from(recent, item => item.coatName), coats.map(coat => coat.color_name), 'Preserve history order and multiple coats of a breed');
assert(recent.every(item => item.image && item.breedName));
const previous = recent;
context.auth.currentUser.uid = 'two';
vm.runInContext(effect, context);
assert.equal(recent, previous, 'Ignore a stale account profile');
async function checkCache() {
  const cacheStart = normalized.lastIndexOf('  useEffect(() => {', normalized.indexOf('    recentDiscoveryFreshUid.current = null;'));
  const cacheEffect = normalized.slice(cacheStart, effectStart);
  let finishRead, cleanup;
  context.auth.currentUser.uid = 'one';
  context.useEffect = fn => { const dispose = fn(); if (dispose) cleanup = dispose; };
  context.AsyncStorage.getItem = key => {
    assert.equal(key, 'doggydex.recent-discoveries.v2:one');
    return new Promise(resolve => { finishRead = resolve; });
  };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  recent = [];
  vm.runInContext(cacheEffect, context);
  finishRead(JSON.stringify(coats.map(coat => coat.coat_name)));
  await flush();
  assert.equal(recent.length, 4, 'Cached discoveries display without collection records');
  cleanup();
  vm.runInContext(cacheEffect, context);
  vm.runInContext(effect, context);
  const fresh = recent;
  finishRead(JSON.stringify([coats[0].coat_name]));
  await flush();
  assert.equal(recent, fresh, 'A delayed cache read cannot overwrite fresh discoveries');
  cleanup();
  vm.runInContext(cacheEffect, context);
  cleanup();
  finishRead(JSON.stringify([coats[0].coat_name]));
  await flush();
  assert.equal(recent, fresh, 'Unmounted cache reads cannot publish');
  console.log('PASS: bundled and cached discoveries, startup, freshness races, ordering and account isolation');
}
checkCache().catch(error => { console.error(error); process.exitCode = 1; });
