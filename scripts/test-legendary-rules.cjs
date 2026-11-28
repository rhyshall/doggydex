const assert = require('node:assert/strict');
const { eligibleLegendaryBreeds, legendaryAvailabilityUpdate } = require('../lib/legendary-rules');
const classes = ['companion', 'sleuth', 'adventurer'];
const tier = { slots: classes.map(c => ({ class: c, breedId: `${c}_legend` })) };
const breeds = Object.fromEntries(classes.flatMap(c => [c, `${c}_legend`].map(id => [id, { class: c }])));
for (const selectedTrainerPath of classes) {
  const profile = { selectedTrainerPath, trainerPathState: { version: 3, stage: 'complete' } };
  const progress = Object.fromEntries(classes.filter(c => c !== selectedTrainerPath).map(c => [c, { discovered: true }]));
  const check = () => eligibleLegendaryBreeds(profile, progress, breeds, tier);
  assert.deepEqual(check(), classes.filter(c => c !== selectedTrainerPath).map(c => `${c}_legend`), 'Each completed class becomes discoverable independently');
  progress[selectedTrainerPath] = { unlockedCoats: ['one-coat'], completed: false };
  assert.deepEqual(check(), [`${selectedTrainerPath}_legend`, ...classes.filter(c => c !== selectedTrainerPath).map(c => `${c}_legend`)]);
  check().forEach(id => { progress[id] = { discovered: true }; });
  assert.deepEqual(check(), [], 'Rewards are never repeated');
}
const profile = { selectedTrainerPath: 'companion', trainerPathState: { version: 3, stage: 'complete' } };
assert.deepEqual(eligibleLegendaryBreeds(profile, { companion: { discovered: true } }, breeds, tier), ['companion_legend']);
assert.deepEqual(eligibleLegendaryBreeds(profile, { companion: { discovered: true } }, { ...breeds, new_live_breed: { class: 'companion' } }, tier), [], 'Live catalog additions count');
assert.deepEqual(eligibleLegendaryBreeds(profile, {}, {}, tier), [], 'Empty catalogs cannot grant rewards');
assert.deepEqual(eligibleLegendaryBreeds({}, {}, breeds, tier), []);
const state = legendaryAvailabilityUpdate(profile, ['companion_legend'], tier);
assert.deepEqual(state.legendaryAvailableBreedIds, ['companion_legend']);
assert.deepEqual(state.pendingClassCompletions, ['companion']);
assert.equal(profile.trainerPathState.legendaryAvailableBreedIds, undefined, 'Do not mutate profile');
assert.equal(legendaryAvailabilityUpdate({ ...profile, trainerPathState: state }, ['companion_legend'], tier), null);
assert.equal(legendaryAvailabilityUpdate({ ...profile, trainerPathState: { ...state, pendingClassCompletions: [] } }, ['companion_legend'], tier), null, 'Acknowledged milestones never replay');
const { getIndividuallyEligibleBreedIds } = require('../lib/personalized-progression');
assert(getIndividuallyEligibleBreedIds({ ...profile, trainerPathState: state }).includes('companion_legend'));
assert.equal(profile.ownedBreedIds, undefined, 'Availability does not imply ownership');
console.log('PASS: independent class completion, partial coat discovery, live catalog, quiz eligibility and durable milestone idempotency.');

const allTier = { slots: [...tier.slots, { class: 'all', breedId: 'shared_one' }, { class: 'all', breedId: 'shared_two' }] };
for (const finalClass of classes) {
  const earlier = classes.filter(c => c !== finalClass).map(c => c + '_legend');
  const before = { ...profile, trainerPathState: { ...profile.trainerPathState, legendaryAvailableBreedIds: earlier } };
  const ids = [...earlier, finalClass + '_legend', 'shared_one', 'shared_two'];
  const combined = legendaryAvailabilityUpdate(before, ids, allTier);
  assert.deepEqual(combined.pendingClassCompletions, ['all']);
  assert.deepEqual(combined.legendaryAvailableBreedIds, ids, 'Final-class and shared legendary eligibility is preserved');
  assert.equal(legendaryAvailabilityUpdate({ ...profile, trainerPathState: { ...combined, pendingClassCompletions: [] } }, ids, allTier), null, 'The overall milestone cannot replay after acknowledgement');
}
assert.equal(require('fs').readFileSync('lib/legendary-rules.js', 'utf8'), require('fs').readFileSync('functions/shared/lib/legendary-rules.js', 'utf8'));
console.log('PASS: simultaneous milestones coalesce for every final class without losing any legendary availability.');
