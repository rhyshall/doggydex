const assert = require('node:assert/strict');
const { config } = require('../lib/trainer-path-rules');
const { getPersonalizedUnlockLevel } = require('../lib/personalized-progression');
const { withDexWildcardSlots, dexTierPosition, dexTypePosition } = require('../lib/dex-tier-slots');
for (const order of [
  ['companion', 'sleuth', 'adventurer'],
  ['sleuth', 'adventurer', 'companion'],
  ['adventurer', 'companion', 'sleuth'],
]) {
  const breeds = ['adventurer', 'companion', 'sleuth'].map(trainerClass => ({ trainerClass }));
  breeds.push({ isWildcardSlot: true });
  breeds.sort((a, b) => dexTypePosition(a, order[0]) - dexTypePosition(b, order[0]));
  assert.deepEqual(breeds.slice(0, 3).map(breed => breed.trainerClass), order);
  assert.equal(breeds[3].isWildcardSlot, true);
}
for (const [pathId, path] of Object.entries(config.paths)) {
  const profile = { onboarding: { firstDiscoveryVersion: 3 }, selectedTrainerPath: pathId, trainerPathState: { wildcardAssignments: {} } };
  const breeds = () => Object.keys(config.breeds).map(id => ({ id, progressRank: getPersonalizedUnlockLevel(id, profile), isLegendary: config.legendaryTier.slots.some(s => s.breedId === id) }));
  const slots = path.tiers.filter(t => t.entries.includes('wildcard'));
  const initial = withDexWildcardSlots(breeds(), profile, config);
  assert.equal(initial.filter(b => b.isWildcardSlot).length, slots.length);
  assert.equal(initial.filter(b => b.isLegendary).length, 5);
  assert(!initial.some(b => !b.isLegendary && b.progressRank == null));
  for (const tier of slots) {
    const id = path.starters[0];
    profile.trainerPathState.wildcardAssignments = { [tier.number]: id };
    const result = withDexWildcardSlots(breeds(), profile, config);
    const assigned = result.find(b => b.id === id);
    assert.equal(assigned.progressRank, config.unlockLevels[tier.number - 1]);
    assert(!result.some(b => b.id === `wildcard-slot-${tier.number}`));
    assert.equal(dexTierPosition(assigned, tier.entries), tier.entries.indexOf('wildcard'));
    assert.equal(new Set(result.map(b => b.id)).size, result.length);
  }
}
const legacy = [{ id: 'a', progressRank: null }];
assert.equal(withDexWildcardSlots(legacy, null, config), legacy);
console.log('PASS: all three paths place wildcard slots within tiers, chosen breeds replace slots without duplicates, legends and legacy views preserved.');
