const assert = require('node:assert/strict');
const { config, transition, STARTERS } = require('../lib/trainer-path-rules');
for (const path of Object.keys(config.paths)) {
  const starter = config.paths[path].starters[0];
  const progress = { [starter]: { discovered: true, unlockedCoats: ['starter-coat'] } };
  let profile = { selectedTrainerPath: path, totalXP: 1000000, trainerPathState: {
    version: 3, progressionRevision: 2, revision: 0, stage: 'complete', processedTiers: [1],
    selections: [], chosenWildcards: [starter], wildcardAssignments: { 1: starter }, completedEvents: [], pending: null,
  } };
  const act = (type, extra = {}) => {
    const action = { type, revision: profile.trainerPathState.revision, ...extra };
    const result = transition(profile, progress, action, () => .5);
    assert(result);
    if (type === 'sync' || type.startsWith('ack-')) assert.deepEqual(result.grants, [], 'Availability/acknowledgement cannot grant discoveries');
    for (const id of result.grants) { assert(STARTERS.includes(id)); progress[id] = { discovered: true, unlockedCoats: ['wildcard-coat'] }; }
    profile = { ...profile, ...result.patch };
    assert.equal(transition(profile, progress, action), null, 'Replayed requests are inert');
  };
  for (let tier = 2; tier <= 16; tier++) {
    act('sync');
    assert.equal(profile.trainerPathState.pending.tier, tier);
    assert.deepEqual(profile.trainerPathState.pending.breedIds, config.paths[path].tiers[tier - 1].entries.filter(id => !['wildcard', 'vacant'].includes(id)));
    assert.equal(profile.leaderboardEligible === true, tier >= 4);
    act('ack-tier');
    if (tier === 4) act('ack-leaderboard');
    if (tier === 5) {
      assert.equal(profile.trainerPathState.pending.phase, 'graduation');
      const wildcard = structuredClone(profile.trainerPathState.pending.resumePending);
      act('ack-graduation');
      assert.deepEqual(profile.trainerPathState.pending, wildcard, 'Graduation preserves the pending Wildcard');
    }
    if (tier >= 5 && tier <= 15) { act('wildcard-pick', { slot: 0 }); act('ack-wildcard'); }
    assert.equal(profile.trainerPathState.pending, null);
    assert.equal(profile.trainerPathState.graduation?.status, tier >= 5 ? 'celebrated' : undefined, 'Graduation starts at Tier 5');
  }
  assert(Object.keys(progress).every(id => STARTERS.includes(id)));
  assert.deepEqual(progress[starter].unlockedCoats, ['starter-coat']);
}
console.log('PASS: all 16 tiers/all paths make breeds discoverable without granting discoveries; Tier 4 access; starters, Wildcards, retries and graduation preserved.');
