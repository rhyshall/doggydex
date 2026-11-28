const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { prependDiscoveries } = require('../lib/recent-discoveries');
const old = [{ coatId: 'old', breedId: 'cattle' }];
assert.deepEqual(prependDiscoveries(old, []), old, 'Repeat answers leave discovery order unchanged');
assert.deepEqual(prependDiscoveries(old, [{ coatId: 'new', breedId: 'terrier' }]), [
  { coatId: 'new', breedId: 'terrier' }, ...old,
]);
assert.deepEqual(old, [{ coatId: 'old', breedId: 'cattle' }], 'Do not mutate saved history');
assert.deepEqual(prependDiscoveries(['old'], [{ coatId: 'old', breedId: 'cattle' }]), old);
assert.equal(prependDiscoveries([], Array.from({ length: 25 }, (_, i) => ({ coatId: String(i) }))).length, 20);
const source = fs.readFileSync('app/(tabs)/index.jsx', 'utf8');
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf('function resolveRecentDiscoveries('), source.indexOf('function getBalancedRankLabel(')), context);
const catalog = new Map(['old', 'new'].map(coatId => [coatId, { coatId, image: 'photo' }]));
assert.equal(context.resolveRecentDiscoveries({}, [{ lastCorrectAt: { seconds: 999 }, unlockedCoats: ['old'] }], catalog).length, 0,
  'A repeat correct answer must not fabricate discovery chronology');
assert.deepEqual(Array.from(context.resolveRecentDiscoveries({ recentlyUnlockedCoats: ['new', 'old', 'new'] }, [], catalog), d => d.coatId), ['new', 'old']);
// Execute the actual callable transaction with synthetic catalog and Firestore.
const server = fs.readFileSync(process.env.RECENT_DISCOVERY_FUNCTION_SOURCE || 'functions/index.js', 'utf8');
const { calculateCollectionUpdate } = require('../lib/progression-rules');
const { absentCollectionUpdate } = require('../lib/quiz-exploration');
let saved = { totalXP: 100, trainerPathState: { stage: 'complete', processedTiers: [1] }, recentlyUnlockedCoats: old };
let previous = { discovered: true, unlockedCoats: ['old'] };
let duplicate = false;
const ref = path => ({ path, collection: name => ({ doc: id => ref(`${path}/${name}/${id}`) }) });
const writes = [];
const tx = {
  get: async r => ({ exists: r.path.includes('/answers/') ? duplicate : true, data: () =>
    r.path.includes('/answers/') ? { result: { duplicate: true } } :
    r.path.includes('/breedProgress/') ? previous :
    r.path.includes('/quizSessions/') ? { correctCount: 0, score: 0, bestStreak: 0 } : saved }),
  set: (r, patch) => { writes.push(patch); if (r.path === 'users/player') saved = { ...saved, ...patch }; },
  create() {}, update() {},
};
const ctx = vm.createContext({ exports: {}, functions: { https: { onCall: f => f } },
  uidFor: () => 'player', db: { doc: ref, runTransaction: f => f(tx) },
  assertActiveAccount: async () => {}, fail: message => { throw Error(message); },
  catalog: async () => ({ coats: { cattle: [{ id: 'old', image_exists: true }, { id: 'new', image_exists: true }] }, breeds: {}, rules: {
    config: { legendaryTier: { slots: [] }, breeds: { cattle: { name: 'Cattle' } } }, breedTier: () => 1, levelForXP: () => 13, eligibleTier: () => 6,
  } }), calculateCollectionUpdate, absentCollectionUpdate, getStreakBonusXP: () => 0, getStarterBonusXP: () => 0,
  prependDiscoveries, stamp: () => 'timestamp',
});
vm.runInContext(server.slice(server.indexOf('exports.trainerCorrectAnswer ='), server.indexOf('exports.finishTrainerQuiz =')), ctx);
(async () => {
  const answer = { breedId: 'cattle', answeredCoatId: 'old', answerId: 'a', sessionId: 's' };
  for (const owned of [false, true]) {
    previous = owned ? { discovered: true, unlockedCoats: ['old'] } : {};
    const before = writes.length;
    const reward = await ctx.exports.trainerCorrectAnswer({ ...answer, answeredCoatId: 'new', isAbsent: true, isFirstAttempt: true }, {});
    assert.equal(reward.isNewBreed, false, 'Not Here never discovers a breed');
    assert.equal(reward.newlyUnlockedCoats.length, 0, 'Not Here never unlocks a coat');
    assert.equal(reward.didCompleteBreed, false);
    assert.equal(reward.legendaryBreedIds.length, 0);
    assert.equal(reward.xpAwarded, 10, 'Keep the normal correct-answer XP without discovery bonuses');
    assert.deepEqual(saved.recentlyUnlockedCoats, old, 'Not Here does not change recent discoveries');
    assert(!writes.slice(before).some(p => 'lastCorrectAt' in p), 'Not Here does not write breed progress');
  }
  previous = { discovered: true, unlockedCoats: ['old'] };
  await ctx.exports.trainerCorrectAnswer(answer, {});
  assert.deepEqual(saved.recentlyUnlockedCoats, old);
  await ctx.exports.trainerCorrectAnswer({ ...answer, answeredCoatId: 'new' }, {});
  assert.deepEqual(saved.recentlyUnlockedCoats.map(e => e.coatId), ['new', 'old']);
  duplicate = true; const count = writes.length;
  await ctx.exports.trainerCorrectAnswer(answer, {});
  assert.equal(writes.length, count, 'Receipt retries never change history');
  const pathServer = fs.readFileSync(process.env.RECENT_DISCOVERY_PATH_SOURCE || 'functions/index.js', 'utf8');
  const profile = { onboarding: { firstDiscoveryVersion: 3 }, recentlyUnlockedCoats: old };
  let patch;
  const pathTx = {
    get: async r => r.path === 'users/player' ? { data: () => profile } : {
      docs: [{ id: 'cattle', data: () => ({ discovered: true, unlockedCoats: ['old'] }) }],
    },
    set: (_ref, value) => { patch = value; },
  };
  const pathContext = vm.createContext({ exports: {}, functions: { https: { onCall: f => f } },
    uidFor: () => 'player', db: { doc: ref, runTransaction: f => f(pathTx) },
    assertActiveAccount: async () => {}, prependDiscoveries,
    createPersonalizedProgression: () => ({}), eligibleLegendaryBreeds: () => [], legendaryAvailabilityUpdate: () => null, grant: () => {},
    defaultCoat: id => ({ id: id === 'cattle' ? 'old' : 'granted' }),
    catalog: async () => ({ coats: {}, breeds: {}, rules: { config: {}, transition: () => ({ patch: {}, grants: ['cattle', 'newbreed'] }) } }),
  });
  vm.runInContext(pathServer.slice(pathServer.indexOf('exports.trainerPathAction ='), pathServer.indexOf('exports.deleteTrainerData =')), pathContext);
  await pathContext.exports.trainerPathAction({ type: 'pick' }, {});
  assert.deepEqual(patch.recentlyUnlockedCoats.map(e => e.coatId), ['granted', 'old'], 'Only new grants enter history; existing breed grants do not reorder it');
  console.log('PASS: actual callable new/repeat/duplicate answers, ordering, deduplication, limit, and no misleading fallback');
})().catch(error => { console.error(error); process.exitCode = 1; });
