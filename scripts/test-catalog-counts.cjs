const assert = require('node:assert/strict');
const { breeds } = require('../data/dog-breeds.json');
const ranks = require('../data/breed-progress-ranks.json');
const levels = require('../data/breed-unlock-levels.json');
const opening = require('../data/opening-breed-tiers.json');
const { STARTER_POOL } = require('../lib/opening-discovery-rules');
const { collectionCompletion } = require('../lib/endgame-rules');
const config = require('../data/trainer-paths-v3.json');

const ids = breeds.map(breed => breed.breed_id || breed.coats?.[0]?.breed_id);
assert(ids.every(Boolean), 'Every bundled breed needs an ID');
assert.equal(new Set(ids).size, ids.length, 'Do not double-count renamed breeds');
assert.deepEqual([...ids].sort(), Object.keys(config.breeds).sort(), 'Trainer catalog must include every breed, including unplaced breeds');
const rankedIds = breeds.filter(breed => breed.progress_rank != null).map(breed => breed.breed_id);
assert.deepEqual([...rankedIds].sort(), Object.keys(ranks).sort(), 'Legacy totals must cover breeds with assigned legacy ranks');
assert.deepEqual([...rankedIds].sort(), [...new Set([
  ...Object.keys(opening.breeds), ...Object.values(STARTER_POOL).flat(),
])].sort(), 'Legacy opening tiers cover assigned breeds without inventing placements for new breeds');
const coatIds = breeds.flatMap(breed => {
  assert.equal(breed.coatCount, breed.coats.length, `${breed.breed_id} coat count`);
  return breed.coats.map(coat => coat.coat_id);
});
assert.equal(new Set(coatIds).size, coatIds.length, 'Do not double-count coat IDs');
assert.deepEqual(levels, [...new Set(Object.values(ranks))].sort((a, b) => a - b));
assert(ids.includes('griffon_nivernais'), 'The new breed must be included offline');
const catalog = ids.map(id => ({ id }));
const previousProgress = ids.filter(id => id !== 'griffon_nivernais')
  .map(id => ({ id, discovered: true }));
assert.equal(collectionCompletion(catalog, [], previousProgress).doggydexComplete, false,
  'Discovering every older breed must not complete the expanded catalog');
const result = collectionCompletion(catalog, [], [...previousProgress, { id: 'griffon_nivernais', discovered: true }]);
assert.equal(result.doggydexComplete, true);
assert.equal(result.total, breeds.length);
console.log(`Catalog counts passed: ${breeds.length} breeds, ${coatIds.length} coats; full completion catalog and assigned legacy ranks validated.`);
