const assert = require('node:assert/strict');
const { config, graduationClass, transition } = require('../lib/trainer-path-rules');
const xpAt = level => Array.from({ length: level - 1 }, (_, i) => require('../lib/progression-rules').xpRequiredForLevel(i + 1)).reduce((sum, xp) => sum + xp, 0);
function fixture(path, level = 7) {
  const ids = config.paths[path].tiers.slice(0, 4).flatMap(t => t.entries).filter(id => config.breeds[id]);
  return {
    ids, progress: Object.fromEntries(ids.map(id => [id, { discovered: true, unlockedCoats: ['old-coat'], completed: false }])),
    profile: { username: 'Trainer', selectedTrainerPath: path, totalXP: xpAt(level), achievements: ['retained'],
      trainerPathState: { version: 3, progressionRevision: 2, revision: 4, originalTrainerPath: path,
        stage: 'complete', processedTiers: [1, 2, 3, 4], completedEvents: ['tier:2', 'tier:3', 'tier:4'], selections: [], chosenWildcards: [], pending: null } },
  };
}
function act(f, type, extra = {}) {
  const request = { type, revision: f.profile.trainerPathState.revision, ...extra };
  const before = structuredClone(f);
  const result = transition(f.profile, f.progress, request);
  assert.deepEqual(f, before, 'Pure checks do not mutate existing data');
  if (result) {
    f.profile = { ...f.profile, ...result.patch };
    for (const id of result.grants) f.progress[id] = { discovered: true };
    assert.equal(transition(f.profile, f.progress, request), null, 'Retry/concurrent stale acknowledgment is inert');
  }
  return result;
}
for (const path of Object.keys(config.paths)) {
  const f = fixture(path);
  act(f, 'sync');
  assert.equal(f.profile.trainerPathState.pending, null, 'No graduation before Tier 5, even with all discoveries');
  f.progress = {};
  f.profile.totalXP = xpAt(10);
  act(f, 'sync');
  assert.equal(f.profile.trainerPathState.pending.phase, 'tier');
  assert.equal(f.profile.trainerPathState.pending.tier, 5);
  act(f, 'ack-tier');
  assert.equal(f.profile.trainerPathState.pending.id, 'graduation');
  assert.equal(f.profile.trainerPathState.pending.trainerClass, path);
  const wildcard = structuredClone(f.profile.trainerPathState.pending.resumePending);
  assert.equal(wildcard.phase, 'wildcard');
  assert.equal(wildcard.tier, 5);
  assert.equal(act(f, 'sync'), null, 'Pending graduation survives restart');
  f.profile = JSON.parse(JSON.stringify(f.profile));
  act(f, 'ack-graduation');
  assert.deepEqual(f.profile.trainerPathState.pending, wildcard, 'Resume exactly the same wildcard selection');
  assert.equal(f.profile.trainerPathState.graduation.status, 'celebrated');
  assert.equal(act(f, 'ack-graduation'), null);
  act(f, 'wildcard-pick', { slot: 0 });
  act(f, 'ack-wildcard');
  assert.equal(f.profile.trainerPathState.pending, null);
  assert.equal(act(f, 'sync'), null, 'Graduation never replays');
  assert.deepEqual(f.profile.achievements, ['retained']);
  assert.equal(f.profile.totalXP, xpAt(10));
  const pastUnlock = fixture(path, 10);
  pastUnlock.profile.trainerPathState.processedTiers.push(5);
  pastUnlock.profile.trainerPathState.completedEvents.push('tier:5', 'wildcard:5');
  act(pastUnlock, 'sync');
  assert.equal(pastUnlock.profile.trainerPathState.pending, null, 'Existing Tier 5 players receive no retroactive popup');
  assert.equal(pastUnlock.profile.trainerPathState.graduation.status, 'celebrated');
  pastUnlock.profile = JSON.parse(JSON.stringify(pastUnlock.profile));
  assert.equal(act(pastUnlock, 'sync'), null, 'Silent reconciliation persists across restarts');
  const existing = fixture(path, 10);
  existing.profile.trainerPathState.completedEvents.push('graduation');
  act(existing, 'sync'); act(existing, 'ack-tier');
  assert.equal(existing.profile.trainerPathState.pending.phase, 'wildcard', 'Previously graduated players skip the celebration');
  const exhausted = fixture(path, 10);
  exhausted.progress = Object.fromEntries(Object.keys(config.breeds).map(id => [id, { discovered: true }]));
  act(exhausted, 'sync'); act(exhausted, 'ack-tier');
  assert.equal(exhausted.profile.trainerPathState.pending.phase, 'graduation', 'Graduation still appears with no wildcard choices left');
  act(exhausted, 'ack-graduation');
  assert.equal(exhausted.profile.trainerPathState.pending, null);
}
const original = fixture('sleuth', 10);
original.profile.trainerPathState.processedTiers.push(5);
original.profile.selectedTrainerPath = 'companion';
assert.equal(graduationClass(original.profile), 'sleuth');
delete original.profile.trainerPathState.originalTrainerPath;
original.profile.firstDiscovery = { breedId: 'german_shepherd' };
assert.equal(graduationClass(original.profile), 'sleuth');
console.log('Tier 5 graduation precedes wildcard in all paths; restart, retries, original class and already-graduated players passed.');
