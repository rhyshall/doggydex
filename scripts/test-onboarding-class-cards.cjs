const assert = require('node:assert/strict');
const { classCardIds, classCardRarity } = require('../lib/onboarding-class-cards');
const { config, openingPool, transition } = require('../lib/trainer-path-rules');
for (const path of Object.keys(config.paths)) {
  const pool = openingPool(path, 'future', []);
  // Every eligible breed can appear in the nine-card sample of a shuffled offer.
  for (const id of pool) assert(classCardIds([id, ...pool.filter(other => other !== id)]).includes(id));
  const cards = classCardIds(pool);
  assert.equal(cards.length, 9);
  assert.equal(new Set(cards).size, 9);
  const picks = [cards[8], cards[2], cards[5]];
  let profile = { selectedTrainerPath: path, trainerPathState: {
    version: 3, progressionRevision: 2, revision: 0, stage: 'pick', phase: 'future', round: 3,
    offer: { breedIds: pool }, choiceTarget: 3, selections: [], processedTiers: [1], completedEvents: [], chosenWildcards: [],
  } };
  const progress = {};
  function act(type, extra = {}) {
    const action = { type, revision: profile.trainerPathState.revision, ...extra };
    const result = transition(profile, progress, action);
    assert(result);
    result.grants.forEach(id => { assert(!progress[id]); progress[id] = { discovered: true }; });
    profile = { ...profile, ...result.patch };
    assert.equal(transition(profile, progress, action), null, 'Retries cannot grant duplicates');
  }
  for (const id of picks) {
    act('pick', { slot: pool.indexOf(id) });
    assert.deepEqual(classCardIds(pool, Object.keys(progress)), cards, 'Cards remain stable after selections');
    act('continue');
  }
  assert.equal(profile.trainerPathState.stage, 'summary');
  assert.equal(Object.keys(progress).length, 3);
  const legacy = classCardIds(pool, [pool.at(-1)]);
  assert.equal(legacy.length, 9);
  assert(legacy.includes(pool.at(-1)), 'Resuming older offers preserves selections');
}
assert.equal(classCardRarity(9), 'Rare!');
assert.equal(classCardRarity(10), 'Rare!');
assert.equal(classCardRarity(11), 'Rare!');
assert.equal(classCardRarity(12), 'Ultra Rare!');
assert.equal(classCardRarity(13), 'Ultra Rare!');
for (const tier of [14, 15, 16]) assert.equal(classCardRarity(tier), 'Ultra Rare!');
for (const tier of [null, 1, 8, 17, 12.5, '14']) assert.equal(classCardRarity(tier), null);
console.log('Class selection passed: nine unique cards, full pool eligibility, stable resume, three authoritative grants, retry safety, rarity tiers.');

// Presentation timing/interaction coverage lives in test-future-discovery-render.cjs.
