const assert = require('node:assert/strict');
const { config, STARTERS, validateConfig, eligibleTier, levelForXP, transition, openingPool } = require('../lib/trainer-path-rules');
const { build } = require('./build-trainer-paths.cjs');
assert.deepEqual(build(require('../data/dog-breeds.json').breeds), config, 'Generated paths must match locked source exactly');
const levels = [1,3,5,7,10,13,17,22,27,33,40,47,54,62,70,80];
assert.deepEqual(config.unlockLevels, levels);
levels.forEach((level, i) => { assert.equal(eligibleTier(level), i + 1); if (i) assert.equal(eligibleTier(level - 1), i); });
assert.equal(eligibleTier(200), 16);
assert.equal(levelForXP(0), 1); assert.equal(levelForXP(250), 2);
function harness(path, existing = {}) {
  let profile = { username: 'Trainer', totalXP: 0 }, progress = structuredClone(existing), writes = [];
  function act(type, extra = {}) {
    const action = { type, revision: profile.trainerPathState?.revision, ...extra };
    const result = transition(profile, progress, action, () => 0.25);
    if (result) { for (const id of result.grants) { assert(!progress[id]?.discovered); progress[id] = { discovered: true, unlockedCoats: [config.breeds[id].defaultCoatId] }; writes.push(id); } profile = { ...profile, ...result.patch }; }
    assert.equal(transition(profile, progress, action), null, 'Retry must be inert');
    profile = JSON.parse(JSON.stringify(profile)); progress = JSON.parse(JSON.stringify(progress));
    return result;
  }
  act('prepare'); act('confirm', { breedId: config.paths[path].starters[0] }); act('continue');
  while (profile.trainerPathState.stage !== 'summary') {
    const state = profile.trainerPathState;
    const slot = state.offer.breedIds.findIndex(id => !progress[id]?.discovered);
    act('pick', { slot }); act('continue');
  }
  act('finish');
  return { act, get profile() { return profile; }, get progress() { return progress; }, writes, setXP(xp) { profile.totalXP = xp; } };
}
for (const path of Object.keys(config.paths)) {
  for (const tier of [11, 12]) assert.equal(config.paths[path].tiers[tier - 1].entries.filter(id => id === 'vacant').length, 0);
  assert(!openingPool(path, 'future', []).includes('vacant'));
  assert(!openingPool(path, 'tier1', []).includes('vacant'));
  const h = harness(path);
  assert.equal(h.writes.length, 7); assert.equal(new Set(h.writes).size, 7);
  assert.equal(h.profile.selectedTrainerPath, path);
  assert.equal(h.profile.trainerPathState.selections.filter(s => s.phase === 'tier1').length, 3);
  assert.equal(h.profile.trainerPathState.selections.filter(s => s.phase === 'future').length, 3);
  assert.equal(openingPool(path, 'tier1', h.writes).length, 4);
  h.setXP(1000000);
  for (let tier = 2; tier <= 16; tier++) {
    h.act('sync'); assert.equal(h.profile.trainerPathState.pending.tier, tier);
    assert.equal(h.profile.trainerPathState.pending.phase, 'tier'); h.act('ack-tier');
    if (tier === 4) { assert(h.profile.leaderboardEligible); h.act('ack-leaderboard'); }
    if (tier === 5) { assert.equal(h.profile.trainerPathState.pending.phase, 'graduation'); h.act('ack-graduation'); }
    if (tier >= 5 && tier <= 15) {
      assert.equal(h.profile.trainerPathState.pending.phase, 'wildcard');
      assert.equal(h.profile.trainerPathState.pending.breedIds.length, 16 - tier);
      assert.equal(h.profile.leaderboardEligible, true);
      h.act('wildcard-pick', { slot: 0 });
      assert.equal(h.profile.trainerPathState.pending.phase, 'wildcard-reveal'); h.act('ack-wildcard');
    }
    if (tier === 3) { assert.equal(h.profile.trainerPathState.pending.phase, 'exploration'); h.act('ack-exploration'); }
    assert.equal(h.profile.trainerPathState.pending, null);
  }
  assert.equal(h.profile.trainerPathState.chosenWildcards.length, 12);
  assert.equal(new Set(h.writes).size, h.writes.length);
  assert(!h.writes.includes('vacant'), 'Vacant slots must never grant a breed');
  assert(config.legendaryTier.slots.every(slot => !h.writes.includes(slot.breedId)), 'Regular tier progression leaves legendary grants to class-discovery reconciliation');
  assert.equal(h.act('sync'), null);
}
const existing = Object.fromEntries(Object.keys(config.breeds).map(id => [id, { discovered: true, unlockedCoats: ['legacy-coat'] }]));
const graduation = harness('sleuth');
const xpAtLevel = level => Array.from({ length: level - 1 }, (_, i) => require('../lib/progression-rules').xpRequiredForLevel(i + 1)).reduce((a, b) => a + b, 0);
graduation.setXP(xpAtLevel(9));
for (let tier = 2; tier <= 4; tier++) { graduation.act('sync'); graduation.act('ack-tier'); if (tier === 3) graduation.act('ack-exploration'); if (tier === 4) graduation.act('ack-leaderboard'); }
assert.equal(graduation.act('sync'), null, 'Graduation waits for Tier 5');
graduation.setXP(xpAtLevel(10)); graduation.act('sync');
assert.equal(graduation.profile.trainerPathState.pending.phase, 'tier', 'Tier 5 does not depend on graduation');
assert.equal(graduation.act('ack-graduation'), null, 'Level alone cannot graduate');
graduation.act('ack-tier');
assert.equal(graduation.profile.trainerPathState.pending.phase, 'graduation');
graduation.act('ack-graduation');
assert.equal(graduation.profile.trainerPathState.pending.phase, 'wildcard');
assert.equal(graduation.profile.trainerPathState.completedEvents.filter(e => e === 'graduation').length, 1);
const legacy = harness('companion', existing);
assert.equal(legacy.writes.length, 0);
assert.equal(legacy.profile.trainerPathState.pending, null);
legacy.setXP(1000000);
for (let tier = 2; tier <= 10; tier++) { legacy.act('sync'); legacy.act('ack-tier'); if (legacy.profile.trainerPathState.pending?.phase === 'graduation') legacy.act('ack-graduation'); if (tier === 3) legacy.act('ack-exploration'); if (tier === 4) { assert.equal(legacy.profile.trainerPathState.pending.phase, 'leaderboard'); legacy.act('ack-leaderboard'); } else assert.equal(legacy.profile.trainerPathState.pending, null); }
assert.equal(STARTERS.length, 12); assert.equal(config.unclassified.length, 0);
const assigned = { basenji: 'adventurer', great_swiss_mountain_dog: 'companion', irish_terrier: 'sleuth', pekingese: 'companion', shiba_inu: 'adventurer' };
assert.deepEqual(config.unplaced, []);
assert.deepEqual(config.legendaryTier.slots, [
  { class: 'companion', breedId: 'azawakh' },
  { class: 'sleuth', breedId: 'xoloitzcuintli' },
  { class: 'adventurer', breedId: 'catahoula_leopard_dog' },
  { class: 'all', breedId: 'kai_ken', requiredClasses: ['companion', 'sleuth', 'adventurer'] },
  { class: 'all', breedId: 'hokkaido', requiredClasses: ['companion', 'sleuth', 'adventurer'] },
]);
for (const path of Object.keys(config.paths)) {
  for (const slot of config.legendaryTier.slots) assert(!openingPool(path, 'future', []).includes(slot.breedId));
}
assert.equal(config.breeds.mudi.class, 'sleuth');
assert.equal(config.breeds.mudi.defaultCoatName, 'Blue Merle');
for (const [path, expectedTier] of Object.entries({ companion: 14, sleuth: 9, adventurer: 14 })) {
  const tiers = config.paths[path].tiers;
  assert.equal(tiers.find(t => t.entries.includes('dandie_dinmont_terrier'))?.number, { companion: 13, sleuth: 16, adventurer: 16 }[path]);
  assert.equal(tiers.find(t => t.entries.includes('mudi'))?.number, expectedTier);
}
assert.equal(config.breeds.norfolk_terrier.class, 'companion');
assert.equal(config.breeds.anatolian_shepherd_dog.class, 'sleuth');
for (const [path, expectedTier] of Object.entries({ companion: 10, sleuth: 7, adventurer: 11 })) {
  const tiers = config.paths[path].tiers;
  assert.equal(tiers.find(t => t.entries.includes('norfolk_terrier'))?.number, path === 'companion' ? 10 : 14);
  assert.equal(tiers.find(t => t.entries.includes('anatolian_shepherd_dog'))?.number, expectedTier);
}
const placements = { companion: [8,4,11,4,7], sleuth: [9,8,4,9,6], adventurer: [3,11,6,11,2] };
for (const [id, cls] of Object.entries(assigned)) {
  assert.equal(config.breeds[id].class, cls);
  for (const path of Object.keys(config.paths)) {
    assert.equal(config.paths[path].tiers.find(t => t.entries.includes(id)).number, placements[path][Object.keys(assigned).indexOf(id)]);
    assert.equal(openingPool(path, 'future', []).includes(id), cls === path);
    assert(!openingPool(path, 'tier1', []).includes(id));
  }
}
const { getIndividuallyEligibleBreedIds } = require('../lib/personalized-progression');
assert(getIndividuallyEligibleBreedIds({ preservedQuizBreedIds: ['basenji'] }).includes('basenji'));
for (const mutate of [
  c => { c.paths.companion.tiers[0].entries[0] = 'unknown'; },
  c => { c.paths.sleuth.starters[0] = c.paths.sleuth.starters[1]; },
  c => { c.breeds.beagle.class = 'REVIEW'; },
  c => { c.breeds.beagle.defaultCoatId = null; },
  c => { c.unlockLevels[1] = 0; },
]) { const invalid = structuredClone(config); mutate(invalid); assert.throws(() => validateConfig(invalid)); }
console.log('PASS: locked source, thresholds, three 3+3 flows, crash/retry replay, tier jumps, Wildcards, exhaustion, Tier 4 leaderboard gating, legacy ownership.');
