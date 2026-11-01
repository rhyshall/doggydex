const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { reconciledQuizTier, confirmedQuizUnlockLevel } = require('../lib/quiz-tier-check');
const { config } = require('../lib/trainer-path-rules');
const tierTwoBreed = config.paths.companion.tiers[1].entries.find(id => id !== 'wildcard' && id !== 'vacant');
const unsynced = { onboarding: { firstDiscoveryVersion: 3 }, selectedTrainerPath: 'companion', totalXP: 99999, trainerPathState: { processedTiers: [1] } };
assert.equal(confirmedQuizUnlockLevel(tierTwoBreed, unsynced), null, 'High XP alone cannot admit unconfirmed tiers after an offline run');
assert.equal(confirmedQuizUnlockLevel(tierTwoBreed, { ...unsynced, trainerPathState: { processedTiers: [1, 2] } }), config.unlockLevels[1]);
const profile = { trainerPathState: { version: 3, progressionRevision: 2, stage: 'complete', processedTiers: [1, 2], pending: null } };
assert.deepEqual(reconciledQuizTier('a', profile, 2), { uid: 'a', tier: 2 });
assert.equal(reconciledQuizTier('a', profile, 3), null);
assert.equal(reconciledQuizTier('a', { trainerPathState: { ...profile.trainerPathState, pending: { tier: 2 } } }, 2), null);
assert.equal(reconciledQuizTier('a', {}, 1), null);
assert.equal(reconciledQuizTier(null, profile, 2), null);
const source = fs.readFileSync('app/quiz.js', 'utf8');
const start = source.indexOf('  const showTierUnlocks = useCallback(');
const end = source.indexOf('  const onboarding =', start);
async function run(reward, uid = 'a', confirmed = null, options = {}) {
  let syncs = 0, reads = 0;
  let playerLevel = options.startLevel ?? 2;
  let ranks = {};
  const ctx = vm.createContext({ modern: options.modern ?? true, auth: { currentUser: { uid } },
    useCallback: fn => fn, showLegacyTierUnlocks: async () => options.success ?? true, eligibleTier: level => level,
    lastTierCheckRef: { current: reconciledQuizTier('a', profile, 2) },
    getConfirmedTrainerProfile: () => confirmed,
    flushTrainerTiers: async () => { syncs++; return options.success ?? true; },
    getDoc: async () => { reads++; return { data: () => ({ ownedBreedIds: ['beagle'] }) }; },
    doc() {}, db: {}, ownedInRun: { current: [] }, setEarlyBreedIds() {},
    quizBreedMetadataRef: { current: [{ id: tierTwoBreed, name: 'New tier breed' }] },
    setBreedProgressRankByName(value) { ranks = value; }, confirmedQuizUnlockLevel,
    setPlayerProgressLevel(update) { playerLevel = update(playerLevel); },
  });
  vm.runInContext(source.slice(start, end), ctx);
  assert.equal(await vm.runInContext('showTierUnlocks', ctx)(reward), options.success ?? true);
  options.inspect?.({ playerLevel, ranks });
  return { syncs, reads };
}
(async () => {
  await run({ level: config.unlockLevels[1] }, 'a', { ...unsynced, trainerPathState: { processedTiers: [1, 2] } }, {
    startLevel: 1,
    inspect({ playerLevel, ranks }) {
      assert.equal(playerLevel, config.unlockLevels[1], 'Confirmed tier updates the level during the same run');
      assert.equal(ranks['New tier breed'], playerLevel, 'New tier breeds now pass the level gate');
    },
  });
  await run({ level: 3 }, 'a', null, { success: false, inspect: ({ playerLevel }) => assert.equal(playerLevel, 2, 'Failed synchronization cannot admit a tier') });
  await run({ level: 3 }, 'a', null, { modern: false, inspect: ({ playerLevel }) => assert.equal(playerLevel, 3, 'Legacy tier celebrations refresh the same run') });
  await run({ level: 3 }, 'a', null, { startLevel: 5, inspect: ({ playerLevel }) => assert.equal(playerLevel, 5, 'Delayed rewards cannot lower the playable level') });
  assert.deepEqual(await run({ level: 2 }), { syncs: 0, reads: 0 }, 'First ordinary answer skips redundant requests');
  for (const reward of [{ level: 3 }, { level: 2, isNewBreed: true }, { level: 2, didCompleteBreed: true }, { level: 2, legendaryBreedIds: ['kai_ken'] }]) {
    assert.deepEqual(await run(reward), { syncs: 1, reads: 1 }, 'Progression changes still synchronize');
  }
  assert.deepEqual(await run({ level: 2 }, 'b'), { syncs: 1, reads: 1 }, 'Another account cannot reuse the check');
  assert.deepEqual(await run({ level: 3 }, 'a', { ownedBreedIds: ['beagle'] }), { syncs: 1, reads: 0 }, 'Reuse the profile already confirmed by tier synchronization');
  console.log('PASS: first-answer sync skipped only for confirmed tiers; pending tiers, unlocks and account switches remain protected.');
})().catch(error => { console.error(error); process.exitCode = 1; });
