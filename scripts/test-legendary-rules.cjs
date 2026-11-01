const assert = require('node:assert/strict');
const { eligibleLegendaryBreeds } = require('../lib/legendary-rules');
const classes = ['companion', 'sleuth', 'adventurer'];
const tier = { slots: classes.map(c => ({ class: c, breedId: `${c}_legend` })) };
const breeds = Object.fromEntries(classes.flatMap(c => [c, `${c}_legend`].map(id => [id, { class: c }])));
for (const selectedTrainerPath of classes) {
  const profile = { selectedTrainerPath, trainerPathState: { version: 3, stage: 'complete' } };
  const progress = Object.fromEntries(classes.filter(c => c !== selectedTrainerPath).map(c => [c, { discovered: true }]));
  const check = () => eligibleLegendaryBreeds(profile, progress, breeds, tier);
  assert.deepEqual(check(), [], 'Other classes must wait for the chosen class');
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
console.log('PASS: legendary class discovery, chosen-class gate, partial coat completion, live catalog and idempotency.');
