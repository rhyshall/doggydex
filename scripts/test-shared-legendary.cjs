const assert = require('node:assert/strict');
const { eligibleLegendaryBreeds } = require('../lib/legendary-rules');
const { config, validateConfig } = require('../lib/trainer-path-rules');
const classes = ['companion', 'sleuth', 'adventurer'];
const shared = ['kai_ken', 'hokkaido'];
const breeds = Object.fromEntries(classes.map(c => [c, { class: c }]));
const tier = { slots: [...classes.map(c => ({ class: c, breedId: `${c}_legend` })), ...shared.map(breedId => ({ class: 'all', breedId }))] };
for (const slot of tier.slots) breeds[slot.breedId] = { class: slot.class };
for (const selectedTrainerPath of classes) {
  const profile = { selectedTrainerPath, trainerPathState: { version: 3, stage: 'complete' } };
  for (let mask = 0; mask < 8; mask++) {
    const progress = Object.fromEntries(classes.filter((_, i) => mask & (1 << i)).map(c => [c, { unlockedCoats: ['one'] }]));
    const eligible = eligibleLegendaryBreeds(profile, progress, breeds, tier);
    assert.deepEqual(eligible.filter(id => shared.includes(id)), mask === 7 ? shared : [], 'Shared legends require all three classes');
    if (mask === 7) {
      assert.equal(eligible.length, 5, 'Legendaries do not require each other');
      assert.deepEqual(eligibleLegendaryBreeds(profile, progress, breeds, tier, id => !shared.includes(id)), eligible.slice(0, 3), 'Missing art does not block existing rewards');
      progress.kai_ken = { discovered: true };
      assert.deepEqual(eligibleLegendaryBreeds(profile, progress, breeds, tier).filter(id => shared.includes(id)), ['hokkaido']);
      progress.hokkaido = { discovered: true };
      assert(!eligibleLegendaryBreeds(profile, progress, breeds, tier).some(id => shared.includes(id)), 'No duplicate rewards');
    }
  }
}
assert(validateConfig(config));
assert.equal(config.legendaryTier.size, 5);
for (const id of shared) assert.equal(config.breeds[id].class, 'all');
const invalid = structuredClone(config);
invalid.legendaryTier.slots[4].breedId = 'kai_ken';
assert.throws(() => validateConfig(invalid), /uniqueness/);
const { buildTrainerCatalog } = require('../lib/default-coats');
const kai = require('../data/dog-breeds.json').breeds.find(b => b.breed_id === 'kai_ken');
const partial = { breeds: { kai_ken: config.breeds.kai_ken }, legendaryTier: config.legendaryTier };
assert.deepEqual(buildTrainerCatalog([kai], kai.coats, partial, () => false).kai_ken.coats, [], 'Pending legendary art does not prevent loading the catalog');
const readyCoats = kai.coats.map(c => ({ ...c, image_exists: true }));
assert.equal(buildTrainerCatalog([kai], readyCoats, partial, () => true).kai_ken.coats[0].order, kai.default_unlock_coat);
console.log('PASS: shared legendary all-class gates, each selected path, partial coat discovery, availability, idempotency, configuration.');
