const assert = require('node:assert/strict');
const { config, transition, eligibleTier, levelForXP } = require('../lib/trainer-path-rules');
const { getPersonalizedUnlockLevel } = require('../lib/personalized-progression');
const xpAt = level => Array.from({ length: level - 1 }, (_, i) => require('../lib/progression-rules').xpRequiredForLevel(i + 1)).reduce((sum, xp) => sum + xp, 0);
for (const path of Object.keys(config.paths)) {
  for (const level of [1, 9, 10, 54, 70, 78, 80]) {
    const starter = config.paths[path].starters[0];
    const wildcard = Object.values(config.paths).flatMap(p => p.starters).find(id => id !== starter);
    const progress = { [starter]: { discovered: true, unlockedCoats: ['original-coat'], completed: true },
      [wildcard]: { discovered: true, unlockedCoats: ['wildcard-coat'] },
      [config.paths[path].tiers[15].entries[0]]: { discovered: true, unlockedCoats: ['preserved-late-coat'] } };
    const originalProgress = structuredClone(progress);
    let profile = { username: 'Existing', selectedTrainerPath: path, totalXP: xpAt(level),
      achievements: ['original'], ownedBreedIds: ['preserved-id'], onboarding: { firstDiscoveryVersion: 3 },
      trainerPathState: { version: 3, revision: 7, stage: 'complete', processedTiers: [1, 2, 3, 4, 5],
        completedEvents: ['tier:2', 'tier:3', 'tier:4', 'graduation', 'tier:5', 'wildcard:5'],
        chosenWildcards: [starter, wildcard], wildcardAssignments: { 1: starter, 5: wildcard }, selections: [], pending: null } };
    const claimed = [];
    function act(type, extra = {}) {
      const action = { type, revision: profile.trainerPathState.revision, ...extra };
      const before = structuredClone(profile);
      const result = transition(profile, progress, action, () => .5);
      assert.deepEqual(profile, before, 'Pure transition must not mutate input');
      if (!result) return false;
      for (const id of result.grants) { assert(!progress[id]?.discovered); progress[id] = { discovered: true, unlockedCoats: ['new-coat'] }; }
      profile = { ...profile, ...result.patch };
      assert.equal(transition(profile, progress, action), null, 'Duplicate request is inert');
      return true;
    }
    for (let i = 0; i < 150; i++) {
      const pending = profile.trainerPathState.pending;
      if (!pending) { if (!act('sync')) break; }
      else if (pending.phase === 'wildcard') { claimed.push(pending.tier); act('wildcard-pick', { slot: 0 }); }
      else act({ tier: 'ack-tier', graduation: 'ack-graduation', 'wildcard-reveal': 'ack-wildcard', leaderboard: 'ack-leaderboard', exploration: 'ack-exploration' }[pending.phase]);
      assert(i < 149, 'Reconciliation must finish');
    }
    assert.equal(profile.trainerPathState.progressionRevision, 2);
    assert.equal(profile.totalXP, xpAt(level));
    assert.equal(levelForXP(profile.totalXP), level);
    assert.deepEqual(profile.achievements, ['original']);
    assert(profile.ownedBreedIds.includes('preserved-id'));
    for (const [id, record] of Object.entries(originalProgress)) assert.deepEqual(progress[id], record);
    assert(!claimed.includes(5), 'Previously claimed Wildcard cannot be claimed again');
    assert(!claimed.includes(16), 'Tier 16 has no Wildcard');
    assert.equal(new Set(claimed).size, claimed.length);
    assert.equal(profile.leaderboardEligible, true, 'Previously reached Tier 4 retains access');
    assert.equal(act('sync'), false, 'Repeated migration is inert');
    assert.deepEqual(profile.trainerPathState.processedTiers, Array.from({ length: eligibleTier(level) }, (_, i) => i + 1));
    for (const tier of config.paths[path].tiers) {
      for (const id of tier.entries.filter(id => id !== 'wildcard')) {
        assert.equal(getPersonalizedUnlockLevel(id, profile), config.unlockLevels[tier.number - 1]);
        if (!originalProgress[id] && !claimed.some(tier => profile.trainerPathState.wildcardAssignments[tier] === id)) assert(!progress[id]?.discovered, `${path} ${id} availability must not grant discovery`);
      }
    }
  }
}
// Complete a persisted old selection before reconciliation, including crash/retry.
for (const phase of ['tier', 'wildcard', 'wildcard-reveal', 'leaderboard']) {
  const state = { version: 3, revision: 4, stage: 'complete', processedTiers: [1, 5], completedEvents: ['graduation'],
    chosenWildcards: ['golden_retriever'], wildcardAssignments: { 1: 'golden_retriever' }, selections: [],
    pending: { id: 'tier:5', tier: 5, phase, breedIds: ['beagle'], selectedBreedId: 'beagle' } };
  const profile = { selectedTrainerPath: 'companion', totalXP: xpAt(12), trainerPathState: state };
  assert.equal(transition(profile, {}, { type: 'sync', revision: 4 }), null, 'Pending selection cannot be replaced');
  const type = { tier: 'ack-tier', wildcard: 'wildcard-pick', 'wildcard-reveal': 'ack-wildcard', leaderboard: 'ack-leaderboard' }[phase];
  const result = transition(profile, {}, { type, slot: 0, revision: 4 });
  assert(result, `Persisted ${phase} remains actionable`);
}
console.log('PASS: all paths, migration boundaries, retained data, claim deduplication, pending selections, discovery eligibility and Tier 4 leaderboards.');
