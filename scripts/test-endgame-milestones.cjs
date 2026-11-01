const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const rules = require('../lib/endgame-rules');

const breeds = [{ id: 'a', breed_name: 'Beagle' }, { id: 'b', breed_name: 'Poodle' }];
const coats = [{ id: 'a1', breed_id: 'a' }, { id: 'a2', breed_id: 'a' }, { id: 'b1', breed_id: 'b' }];
const partial = [{ id: 'a', discovered: true, unlockedCoats: ['a1', 'a2'] }];
assert.equal(rules.collectionCompletion([], [], []).doggydexComplete, false, 'An empty catalog is never complete');
assert.equal(rules.collectionCompletion(breeds, coats, partial).doggydexComplete, false, 'Missing breeds block discovery');
const discovered = [...partial, { id: 'b', discovered: true, completed: true, unlockedCoats: [] }];
assert.equal(rules.collectionCompletion(breeds, coats, discovered).doggydexComplete, true);
assert.equal(rules.collectionCompletion(breeds, coats, discovered).ultimateDogMaster, false, 'A stale completed flag is not mastery');
const mastered = [...partial, { id: 'b', discovered: true, unlockedCoats: ['b1'] }];
assert.equal(rules.collectionCompletion(breeds, coats, mastered).ultimateDogMaster, true);
assert.equal(rules.collectionCompletion([...breeds, breeds[0]], coats, mastered).total, 2, 'Catalog IDs are unique');
assert.equal(rules.collectionCompletion([...breeds, { id: 'c' }], coats, mastered).doggydexComplete, false, 'Future breeds increase the requirement');
assert.equal(rules.collectionCompletion(breeds, [...coats, { id: 'b2', breed_id: 'b' }], mastered).ultimateDogMaster, false, 'New coats invalidate stale mastery before earning');
assert.equal(rules.collectionCompletion(breeds, coats.filter(coat => coat.breed_id === 'a'), mastered).ultimateDogMaster, false, 'A breed with no coats cannot be mastered');
assert.equal(rules.collectionCompletion(breeds, coats, [...partial, { id: 'retired', discovered: true, completed: true }]).doggydexComplete, false, 'Retired/orphan records cannot replace a missing breed');

const source = fs.readFileSync(require.resolve('../lib/endgame-store.js'), 'utf8');
const { code } = babel.transformSync(source, {
  configFile: false, babelrc: false,
  plugins: [() => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })],
});
const documents = new Map();
let offline = false;
let progressReads = 0;
let commitCount = 0;
let beforeTransaction = null;
let serial = Promise.resolve();
const auth = { currentUser: { uid: 'player' } };
function snapshot(key) { return { id: key.split('/').at(-1), exists: () => documents.has(key), data: () => structuredClone(documents.get(key)) }; }
function merge(left, right) {
  const result = { ...left };
  for (const [key, value] of Object.entries(right)) {
    result[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge(result[key], value) : value;
  }
  return result;
}
const context = vm.createContext({
  ...rules, db: {}, auth,
  doc: (_, ...parts) => parts.join('/'), collection: (_, ...parts) => parts.join('/'),
  serverTimestamp: () => 'server-time',
  getDocFromServer: async key => { if (offline) throw new Error('offline'); return snapshot(key); },
  getDocsFromServer: async key => {
    if (key.endsWith('/breedProgress')) progressReads++;
    if (offline) throw new Error('offline');
    return { docs: [...documents.keys()].filter(path => path.startsWith(key + '/') && path.split('/').length === key.split('/').length + 1).map(snapshot) };
  },
  runTransaction: async (_, callback) => {
    const task = serial.then(async () => {
      if (offline) throw new Error('offline');
      beforeTransaction?.(); beforeTransaction = null;
      const attempt = async commit => {
        const writes = [];
        const result = await callback({
          get: async key => snapshot(key),
          set: (key, value) => writes.push(() => documents.set(key, merge(documents.get(key), value))),
          update: (key, fields) => writes.push(() => {
            const data = structuredClone(documents.get(key));
            for (const [path, value] of Object.entries(fields)) {
              const parts = path.split('.'); let target = data;
              for (const part of parts.slice(0, -1)) target = target[part];
              target[parts.at(-1)] = value;
            }
            documents.set(key, data);
          }),
        });
        if (commit) { writes.forEach(write => write()); commitCount += writes.length; }
        return result;
      };
      await attempt(false); // Simulated retry must not have any side effects.
      return attempt(true);
    });
    serial = task.catch(() => {});
    return task;
  },
});
vm.runInContext(code, context);

function seed(records) {
  documents.clear();
  documents.set('users/player', { totalXP: 1234, trainerRank: 'Top Dog' });
  breeds.forEach(breed => documents.set(`breeds/${breed.id}`, breed));
  coats.forEach(coat => documents.set(`coats/${coat.id}`, coat));
  records.forEach(record => documents.set(`users/player/breedProgress/${record.id}`, record));
}

(async () => {
  seed(partial);
  documents.set('users/player', { onboarding: { firstDiscoveryVersion: 3 }, ownedBreedIds: ['a'] });
  progressReads = 0;
  assert.equal((await context.reconcileEndgameMilestones('player')).length, 0);
  assert.equal(progressReads, 0, 'Incomplete V3 collections avoid the full progress scan');
  documents.set('users/player', { onboarding: { firstDiscoveryVersion: 3 }, ownedBreedIds: ['a', 'b'] });
  assert.equal((await context.reconcileEndgameMilestones('player')).length, 0, 'Ownership summary alone cannot award completion');
  assert.equal(progressReads, 1, 'Potential completion still validates actual progress');
  documents.set('users/player/breedProgress/b', mastered[1]);
  assert.deepEqual(Array.from(await context.reconcileEndgameMilestones('player')), rules.ENDGAME_ORDER);
  seed(partial);
  assert.equal((await context.reconcileEndgameMilestones('player')).length, 0);
  documents.set('users/player/breedProgress/b', discovered[1]);
  assert.deepEqual(Array.from(await context.reconcileEndgameMilestones('player')), ['doggydexComplete']);
  let profile = documents.get('users/player');
  const earned = structuredClone(profile.collectionMilestones.doggydexComplete);
  assert.equal(earned.totalBreeds, 2, 'The stored celebration count comes from the live catalog');
  assert.equal(profile.totalXP, 1234, 'Cosmetic awards do not modify XP or ranks');
  assert.equal(profile.trainerRank, 'Top Dog');
  const writesBeforeRepeat = commitCount;
  await context.reconcileEndgameMilestones('player');
  assert.equal(commitCount, writesBeforeRepeat, 'Repeated checks never rewrite an earned achievement');

  const claims = await Promise.all([context.claimNextEndgameCelebration('player'), context.claimNextEndgameCelebration('player')]);
  assert.equal(claims.filter(Boolean).length, 1, 'Two devices cannot start the same celebration');
  assert.equal(claims.find(Boolean).kind, 'doggydexComplete');
  assert.equal(await context.claimNextEndgameCelebration('player'), null, 'Reopening/reinstalling cannot replay a claimed show');
  documents.set('users/player/breedProgress/b', mastered[1]);
  assert.deepEqual(Array.from(await context.reconcileEndgameMilestones('player')), ['ultimateDogMaster']);
  const masterClaim = await context.claimNextEndgameCelebration('player');
  assert.equal(masterClaim.kind, 'ultimateDogMaster');
  assert.equal(masterClaim.totalBreeds, 2);
  assert.equal(await context.claimNextEndgameCelebration('player'), null);
  documents.set('breeds/c', { id: 'c' });
  await context.reconcileEndgameMilestones('player');
  profile = documents.get('users/player');
  assert(profile.collectionMilestones.doggydexComplete.earnedAt);
  assert(profile.collectionMilestones.ultimateDogMaster.earnedAt, 'Catalog growth never revokes cosmetics');
  assert.equal(profile.collectionMilestones.ultimateDogMaster.totalBreeds, 2, 'Historical milestone count stays accurate');

  seed(mastered);
  assert.deepEqual(Array.from(await context.reconcileEndgameMilestones('player')), rules.ENDGAME_ORDER, 'Simultaneous milestones queue discovery first');
  assert.equal((await context.claimNextEndgameCelebration('player')).kind, 'doggydexComplete');
  assert.equal((await context.claimNextEndgameCelebration('player')).kind, 'ultimateDogMaster');

  seed(mastered);
  beforeTransaction = () => documents.delete('users/player/breedProgress/b');
  assert.equal((await context.reconcileEndgameMilestones('player')).length, 0, 'Progress is revalidated inside the transaction');
  assert.equal(documents.get('users/player').collectionMilestones, undefined);
  offline = true;
  await assert.rejects(context.reconcileEndgameMilestones('player'), /offline/);
  assert.equal(documents.get('users/player').collectionMilestones, undefined, 'Offline/partial caches cannot award');
  offline = false;
  documents.set('users/player/breedProgress/b', mastered[1]);
  await context.reconcileEndgameMilestones('player');
  offline = true;
  await assert.rejects(context.claimNextEndgameCelebration('player'), /offline/);
  assert.equal(documents.get('users/player').collectionMilestones.doggydexComplete.celebrationStartedAt, undefined, 'Failed claims stay pending');
  offline = false;
  auth.currentUser = { uid: 'other' };
  await assert.rejects(context.claimNextEndgameCelebration('player'), /Account changed/);
  assert.throws(() => context.reconcileEndgameMilestones('player'), /Account changed/);
  console.log('Endgame eligibility, dynamic catalogs, separate awards, retry/race-safe persistence, once-only playback, offline recovery and account isolation passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
