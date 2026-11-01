const assert = require('node:assert/strict');
const { config, validateConfig, openingPool, breedTier } = require('../lib/trainer-path-rules');
const { buildTrainerCatalog } = require('../lib/default-coats');
const { eligibleLegendaryBreeds } = require('../lib/legendary-rules');
const data = require('../data/dog-breeds.json').breeds;
const breed = data.find(b => b.breed_id === 'skye_terrier');
assert.equal(breed.class, 'sleuth');
assert(!breed.tier_unassigned);
assert.equal(breed.progressRank, null);
assert.deepEqual(breed.coats.map(c => c.color_name), ['Black', 'Gray', 'Cream', 'Fawn']);
assert.equal(breed.coatCount, 4);
const ids = data.flatMap(b => b.coats).map(c => c.coat_id);
assert.equal(new Set(ids).size, ids.length, 'Existing coat IDs must not be reused');
assert.equal(new Set(data.map(b => b.breed_id)).size, data.length);
for (const coat of breed.coats) {
  assert.equal(coat.breed_id, breed.breed_id);
  assert.equal(coat.img_filename, coat.coat_name.replace('__', '_') + '.jpg');
  assert.equal(coat.image_exists, true);
}
validateConfig(config);
for (const path of Object.keys(config.paths)) {
  assert.equal(breedTier(path, breed.breed_id), path === 'sleuth' ? 12 : 16);
  assert.equal(config.paths[path].tiers[14].size, 8);
  assert.equal(config.paths[path].tiers.flatMap(t => t.entries).filter(id => id === breed.breed_id).length, 1);
  assert(!config.paths[path].starters.includes(breed.breed_id));
  assert(!openingPool(path, 'tier1', []).includes(breed.breed_id));
  assert.equal(openingPool(path, 'future', []).includes(breed.breed_id), path === 'sleuth');
}
const subset = { ...config, breeds: { skye_terrier: config.breeds.skye_terrier } };
assert.equal(buildTrainerCatalog([breed], breed.coats, subset, () => true, true).skye_terrier.coats.length, 4);
const profile = { selectedTrainerPath: 'sleuth', trainerPathState: { version: 3, stage: 'complete' } };
const progress = Object.fromEntries(Object.keys(config.breeds).filter(id => id !== breed.breed_id && !config.legendaryTier.slots.some(s => s.breedId === id)).map(id => [id, { discovered: true }]));
assert(!eligibleLegendaryBreeds(profile, progress, config.breeds, config.legendaryTier).includes('xoloitzcuintli'), 'A placed Sleuth breed participates in class discovery requirements');
const invalid = structuredClone(config);
invalid.breeds.skye_terrier.tier_unassigned = true;
invalid.unplaced = ['skye_terrier'];
assert.throws(() => validateConfig(invalid), /unassigned/);
console.log(`PASS: ${data.length} breeds; Skye Terrier has four coats and appears once per path: Sleuth Tier 12, Companion/Adventurer Tier 16, with normal discovery eligibility.`);
