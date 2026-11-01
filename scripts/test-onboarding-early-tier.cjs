const assert = require('node:assert/strict');
const fs = require('node:fs');
const { config, openingPool, breedTier, transition } = require('../lib/trainer-path-rules');

for (const path of Object.keys(config.paths)) {
  const pool = openingPool(path, 'future', []);
  const early = pool.filter(id => [2, 3].includes(breedTier(path, id)));
  const later = pool.filter(id => !early.includes(id));
  for (const alreadyEarly of [false, true]) {
    for (const sample of [0, .25, .75, .999]) {
      const chosen = [alreadyEarly ? early[0] : later[0], later[1]];
      // Reproduce a saved round whose nine visible cards contain only later tiers.
      const offer = [...later, ...early];
      const profile = { selectedTrainerPath: path, trainerPathState: {
        version: 3, progressionRevision: 2, revision: 7, stage: 'pick', phase: 'future', round: 5,
        offer: { breedIds: offer }, choiceTarget: 3,
        selections: chosen.map(breedId => ({ breedId, phase: 'future' })),
        processedTiers: [1], completedEvents: [], chosenWildcards: [],
      } };
      const progress = Object.fromEntries(chosen.map(id => [id, { discovered: true }]));
      const action = { type: 'pick', revision: 7, slot: 2 };
      const before = JSON.stringify(profile);
      const result = transition(profile, progress, action, () => sample);
      const next = result.patch.trainerPathState;
      assert.equal(JSON.stringify(profile), before, 'Input remains immutable');
      assert.equal(result.grants.length, 1);
      assert(!progress[result.grants[0]], 'Never grants an owned breed');
      assert(next.selections.some(s => early.includes(s.breedId)), 'Three picks include Tier 2 or 3');
      assert.deepEqual(next.selections.slice(0, 2), profile.trainerPathState.selections);
      assert.equal(next.offer.breedIds[action.slot], result.grants[0], 'Tapped slot reveals the granted breed');
      assert.deepEqual(new Set(next.offer.breedIds), new Set(offer), 'Pool membership stays intact');
      chosen.forEach(id => assert.equal(next.offer.breedIds.indexOf(id), offer.indexOf(id), 'Previously revealed cards stay in place'));
      if (alreadyEarly) assert.equal(result.grants[0], offer[action.slot], 'No swap when requirement already met');
      else assert(early.includes(result.grants[0]));
      progress[result.grants[0]] = { discovered: true };
      const saved = JSON.parse(JSON.stringify({ ...profile, ...result.patch }));
      assert.equal(transition(saved, progress, action), null, 'Retry after reload is inert');
      const finished = transition(saved, progress, { type: 'continue', revision: next.revision });
      assert.equal(finished.patch.trainerPathState.stage, 'summary');
      assert.equal(finished.grants.length, 0, 'Continue cannot award extra breeds');
    }
  }
}
assert.equal(fs.readFileSync('lib/trainer-path-rules.js', 'utf8'), fs.readFileSync('functions/shared/lib/trainer-path-rules.js', 'utf8'), 'Server and local rules match');
console.log('PASS: guaranteed early-tier onboarding pick, existing early picks, stable revealed cards, saved swaps, pool preservation and retry safety across all paths.');
