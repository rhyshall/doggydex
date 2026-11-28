const bundledConfig = require('../data/trainer-paths-v3.json');
const { xpRequiredForLevel } = require('./progression-rules');
const LEADERBOARD_UNLOCK_TIER = 4;
function validateConfig(value) {
  const check = (condition, message) => { if (!condition) throw new Error(`Invalid Trainer Paths: ${message}`); };
  check(value.version === 3 && value.progressionRevision === 2 && value.unlockLevels.length === 16, 'version or thresholds');
  check(value.unlockLevels.join(',') === '1,3,5,7,10,13,17,22,27,33,40,47,54,62,70,80', 'required unlock levels');
  check(value.unlockLevels.every((n, i) => Number.isInteger(n) && (i === 0 ? n === 1 : n > value.unlockLevels[i - 1])), 'threshold order');
  const starters = Object.values(value.paths).flatMap(p => p.starters);
  check(starters.length === 12 && new Set(starters).size === 12, 'starter membership');
  for (const [path, p] of Object.entries(value.paths)) {
    check(['companion', 'sleuth', 'adventurer'].includes(path) && p.tiers.length === 16, 'path or tier count');
    check(p.starters.length === 4 && p.starters.every(id => value.breeds[id]?.class === path), 'starter class');
    const regular = p.tiers.flatMap(t => t.entries.filter(id => id !== 'wildcard' && id !== 'vacant'));
    check(new Set(regular).size === regular.length, 'duplicate breed');
    p.tiers.forEach((tier, index) => {
      check(tier.number === index + 1 && tier.entries.length === tier.size, 'tier size');
      check(tier.entries.filter(id => id === 'wildcard').length === (index === 0 || index >= 4 && index < 15 ? 1 : 0), 'wildcard position');
      check(tier.entries.every(id => id === 'wildcard' || id === 'vacant' || value.breeds[id]?.class && !starters.includes(id)), 'breed identity');
    });
  }
  for (const b of Object.values(value.breeds)) check(Number.isInteger(b.defaultCoatId) && b.defaultCoatId > 0 && (!b.class || ['companion','sleuth','adventurer','all'].includes(b.class)), 'class or default coat');
  const legendary = value.legendaryTier;
  check(Number.isInteger(legendary?.size) && legendary.size >= 3 && legendary.slots?.length === legendary.size, 'legendary slots');
  check(['companion', 'sleuth', 'adventurer'].every(cls => legendary.slots.filter(slot => slot.class === cls).length === 1) && new Set(legendary.slots.map(slot => slot.breedId)).size === legendary.size, 'legendary uniqueness');
  check(Object.entries(value.breeds).every(([id, b]) => b.class !== 'all' || legendary.slots.some(s => s.breedId === id && s.class === 'all')), 'shared classes require legendary placement');
  for (const slot of legendary.slots) {
    check(value.breeds[slot.breedId]?.class === slot.class, 'legendary class');
    check(Object.values(value.paths).every(p => !p.starters.includes(slot.breedId) && !p.tiers.some(t => t.entries.includes(slot.breedId))), 'legendary breed in regular tiers');
  }
  for (const p of Object.values(value.paths)) {
    const ids = [...starters, ...p.tiers.flatMap(t => t.entries.filter(id => id !== 'wildcard' && id !== 'vacant')), ...legendary.slots.map(s => s.breedId)];
    const unplaced = value.unplaced || [];
    check(new Set(unplaced).size === unplaced.length && unplaced.every(id => value.breeds[id]?.tier_unassigned === true && !ids.includes(id)), 'unassigned breed placement');
    check(Object.entries(value.breeds).every(([id, breed]) => !breed.tier_unassigned || unplaced.includes(id)), 'unassigned breed declaration');
    check(ids.length + unplaced.length === Object.keys(value.breeds).length && Object.keys(value.breeds).every(id => ids.includes(id) || unplaced.includes(id)), 'complete catalog coverage');
  }
  return true;
}
function freeze(value) { Object.values(value).forEach(v => { if (v && typeof v === 'object') freeze(v); }); return Object.freeze(value); }
function createTrainerPathRules(config) {
validateConfig(config);
const STARTERS = Object.values(config.paths).flatMap(p => p.starters);
function eligibleTier(level) { return config.unlockLevels.reduce((tier, threshold, i) => Number(level) >= threshold ? i + 1 : tier, 0); }
function breedTier(path, id) { if (id === 'vacant' || id === 'wildcard') return null; return config.paths[path]?.tiers.find(t => t.entries.includes(id))?.number ?? null; }
function starterPath(id) { return Object.keys(config.paths).find(p => config.paths[p].starters.includes(id)) || null; }
function levelForXP(xp) { let level = 1, remaining = Math.max(0, Number(xp) || 0); while (remaining >= xpRequiredForLevel(level)) { remaining -= xpRequiredForLevel(level); level++; } return level; }
function shuffled(ids, random = Math.random) { const out = [...ids]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
function ownedIds(progress) { return Object.keys(progress).filter(id => progress[id]?.discovered || progress[id]?.unlockedCoats?.length); }
function graduationClass(profile) {
  const path = profile.trainerPathState?.originalTrainerPath || starterPath(profile.firstDiscovery?.breedId) || profile.selectedTrainerPath;
  return config.paths[path] && profile.trainerPathState?.processedTiers?.includes(5) ? path : null;
}
function openingPool(path, phase, owned, breeds = config.breeds) {
  const tiers = config.paths[path].tiers;
  return (phase === 'tier1' ? tiers[0].entries : tiers.slice(1).flatMap(t => t.entries).filter(id => breeds[id]?.class === path))
    .filter(id => id !== 'wildcard' && id !== 'vacant' && !owned.includes(id));
}
// Only this pure state machine determines rewards. Every caller persists patch and
// grants in one transaction; action revision makes retries and stale taps inert.
function transition(profile, progress, action, random = Math.random, breeds = config.breeds) {
  const state = profile.trainerPathState;
  if (state && action.revision !== state.revision) return null;
  const next = state ? JSON.parse(JSON.stringify(state)) : { version: 3, progressionRevision: config.progressionRevision, revision: 0, stage: 'choose', round: 0, selections: [], processedTiers: [1], completedEvents: [], chosenWildcards: [], pending: null };
  const patch = {}, grants = [], owned = new Set(ownedIds(progress));
  if (next.stage === 'complete' && next.processedTiers.some(tier => tier >= LEADERBOARD_UNLOCK_TIER) && !profile.leaderboardEligible) patch.leaderboardEligible = true;
  next.completedEvents ||= [];
  next.chosenWildcards ||= [];
  let path = profile.selectedTrainerPath;
  // Older releases inserted graduation before the Tier 5 reward. Resume that
  // reward without treating the old level gate as discovery completion.
  if (next.pending?.phase === 'graduation' && next.pending.tier && next.pending.id !== 'graduation') next.pending.phase = 'tier';
  function reconcileGraduation() {
    const pending = next.pending;
    const beforeWildcard = pending?.phase === 'wildcard' && pending.tier >= 5;
    if (next.stage !== 'complete' || (pending && !beforeWildcard) || next.graduation?.status === 'celebrated') return false;
    const cls = graduationClass({ ...profile, trainerPathState: next });
    if (!cls) return false;
    next.originalTrainerPath ||= cls;
    // Only the successful acknowledgement of the Tier 5 celebration creates
    // a new graduation. Existing unlocked profiles are reconciled silently.
    const justAcknowledgedTier5 = action.type === 'ack-tier'
      && state?.pending?.tier === 5 && next.processedTiers.includes(5);
    const celebrated = next.completedEvents.includes('graduation') || !justAcknowledgedTier5;
    if (celebrated && !next.completedEvents.includes('graduation')) next.completedEvents.push('graduation');
    next.graduation = { trainerClass: cls, status: celebrated ? 'celebrated' : 'pending' };
    if (!celebrated) next.pending = { id: 'graduation', phase: 'graduation', trainerClass: cls, ...(pending ? { resumePending: pending } : {}) };
    return true;
  }
  function grant(id) { if (!owned.has(id)) { grants.push(id); owned.add(id); } }
  function pool(phase) {
    next.phase = phase;
    next.offer = { breedIds: shuffled(openingPool(path, phase, [...owned], breeds), random) };
    next.choiceTarget = Math.min(3, next.offer.breedIds.length);
    next.stage = 'pick';
    if (!next.choiceTarget) {
      if (phase === 'tier1') pool('future');
      else { next.stage = 'summary'; next.discoveredTotal = owned.size; }
    }
  }
  function settleTier() {
    const tier = next.pending.tier;
    // Existing Tier 3 players already have tier:3 in the durable ledger.
    // A progression migration must not replay the new feature reward.
    if (tier === 3 && next.pending.explorationUnlock && !next.completedEvents.includes('exploration')
        && !next.completedEvents.includes('tier:3') && !next.previousProcessedTiers?.includes(3)) {
      next.pending.phase = 'exploration';
      return;
    }
    if (!next.completedEvents.includes(`tier:${tier}`)) next.completedEvents.push(`tier:${tier}`);
    next.pending = null;
  }
  function afterWildcard() {
    next.completedEvents.push(`wildcard:${next.pending.tier}`);
    settleTier();
  }
  if (!state) {
    if (action.type !== 'prepare' || !profile.username) throw new Error('Confirm your Trainer Name first.');
  } else if (action.type === 'select' && next.stage === 'choose') {
    if (!starterPath(action.breedId)) throw new Error('Choose a protected starter.');
    next.selectedBreedId = action.breedId;
  } else if (action.type === 'confirm' && next.stage === 'choose') {
    path = starterPath(action.breedId); if (!path) throw new Error('Choose a protected starter.');
    next.originalTrainerPath = path;
    grant(action.breedId); next.selectedBreedId = action.breedId;
    next.chosenWildcards = [action.breedId]; next.stage = 'first-reveal';
    next.wildcardAssignments = { 1: action.breedId };
    patch.selectedTrainerPath = path; patch.starterCategory = path; patch.trainerStyle = path;
    patch.firstDiscovery = { breedId: action.breedId, breedName: config.breeds[action.breedId].name, isFirstDog: true, category: path };
  } else if (action.type === 'continue' && next.stage === 'first-reveal') pool('tier1');
  else if (action.type === 'pick' && next.stage === 'pick') {
    let id = next.offer.breedIds[action.slot];
    if (!Number.isInteger(action.slot) || !id || owned.has(id)) throw new Error('This card is no longer available.');
    const isEarlyTier = breedId => [2, 3].includes(breedTier(path, breedId));
    const futurePicks = next.selections.filter(selection => selection.phase === 'future');
    // Resolve only the final hidden card when the round still needs an early-tier
    // discovery. Persist the swap with the grant so reloads and retries agree.
    if (next.phase === 'future' && futurePicks.length === next.choiceTarget - 1 &&
        !futurePicks.some(selection => isEarlyTier(selection.breedId)) && !isEarlyTier(id)) {
      const candidates = next.offer.breedIds.filter(candidate => !owned.has(candidate) && isEarlyTier(candidate));
      if (candidates.length) {
        const replacement = candidates[Math.floor(random() * candidates.length)];
        const replacementSlot = next.offer.breedIds.indexOf(replacement);
        next.offer.breedIds[replacementSlot] = id;
        next.offer.breedIds[action.slot] = replacement;
        id = replacement;
      }
    }
    grant(id); next.selectedSlot = action.slot; next.stage = 'reveal';
    next.selections.push({ breedId: id, phase: next.phase });
  } else if (action.type === 'continue' && next.stage === 'reveal') {
    next.round++;
    if (next.selections.filter(s => s.phase === next.phase).length < next.choiceTarget) next.stage = 'pick';
    else if (next.phase === 'tier1') pool('future');
    else { next.stage = 'summary'; next.discoveredTotal = owned.size; }
  } else if (action.type === 'finish' && next.stage === 'summary') next.stage = 'complete';
  else if (action.type === 'sync' && next.stage === 'complete' && !next.pending) {
    const eligible = eligibleTier(levelForXP(profile.totalXP));
    const migrating = next.progressionRevision !== config.progressionRevision;
    if (migrating) {
      // Keep the claim ledger and selections intact. Revisit regular rewards
      // because an already-processed tier can now contain different breeds.
      next.previousProcessedTiers = [...next.processedTiers];
      next.processedTiers = [1];
      next.progressionRevision = config.progressionRevision;
    }
    if (!profile.leaderboardEligible && next.processedTiers.some(tier => tier >= LEADERBOARD_UNLOCK_TIER)) patch.leaderboardEligible = true;
    const graduationChanged = reconcileGraduation();
    const tier = !next.pending && config.paths[path].tiers.find(t => t.number > 1 && t.number <= eligible && !next.processedTiers.includes(t.number));
    if (!tier && !migrating && !patch.leaderboardEligible && !graduationChanged) return null;
    if (tier) {
      const ids = tier.entries.filter(id => id !== 'wildcard' && id !== 'vacant');
      next.processedTiers.push(tier.number);
      if (tier.number >= LEADERBOARD_UNLOCK_TIER && !profile.leaderboardEligible) patch.leaderboardEligible = true;
      const claimed = next.completedEvents.includes(`wildcard:${tier.number}`) || next.wildcardAssignments?.[tier.number];
      const needsWildcard = tier.entries.includes('wildcard') && !claimed;
      if (grants.length || needsWildcard || !next.completedEvents.includes(`tier:${tier.number}`)) {
        next.pending = { id: `tier:${tier.number}`, tier: tier.number, phase: 'tier', breedIds: ids, grantedIds: [...grants], ...(tier.number === 3 ? { explorationUnlock: !next.completedEvents.includes('tier:3') && !next.previousProcessedTiers?.includes(3) } : {}) };
      }
    }
  } else if (action.type === 'ack-graduation' && next.pending?.phase === 'graduation') {
    if (!next.completedEvents.includes('graduation')) next.completedEvents.push('graduation');
    next.graduation = { trainerClass: next.pending.trainerClass, status: 'celebrated' };
    next.pending = next.pending.resumePending || null;
  } else if (action.type === 'ack-tier' && next.pending?.phase === 'tier') {
    if (config.paths[path].tiers[next.pending.tier - 1].entries.includes('wildcard')
        && !next.completedEvents.includes(`wildcard:${next.pending.tier}`) && !next.wildcardAssignments?.[next.pending.tier]) {
      const ids = STARTERS.filter(id => !owned.has(id) && !next.chosenWildcards.includes(id));
      next.pending.phase = 'wildcard'; next.pending.breedIds = shuffled(ids, random);
      if (!ids.length) afterWildcard();
    } else if (next.pending.tier === LEADERBOARD_UNLOCK_TIER && !next.completedEvents.includes('leaderboard')) {
      next.pending.phase = 'leaderboard';
    } else settleTier();
  } else if (action.type === 'wildcard-pick' && next.pending?.phase === 'wildcard') {
    const ids = next.pending.breedIds;
    const id = ids[action.slot];
    if (!Number.isInteger(action.slot) || !id || owned.has(id)) throw new Error('This card is no longer available. Reload your cards.');
    grant(id); next.chosenWildcards.push(id); next.pending.selectedBreedId = id; next.pending.phase = 'wildcard-reveal';
    next.wildcardAssignments = { ...next.wildcardAssignments, [next.pending.tier]: id };
  } else if (action.type === 'refresh-wildcard' && next.pending?.phase === 'wildcard') {
    next.pending.breedIds = next.pending.breedIds.filter(id => !owned.has(id));
    if (!next.pending.breedIds.length) afterWildcard();
  } else if (action.type === 'ack-wildcard' && next.pending?.phase === 'wildcard-reveal') afterWildcard();
  else if (action.type === 'ack-exploration' && next.pending?.phase === 'exploration') { next.completedEvents.push('exploration'); settleTier(); }
  else if (action.type === 'ack-leaderboard' && next.pending?.phase === 'leaderboard') { next.completedEvents.push('leaderboard'); settleTier(); }
  else return null;
  reconcileGraduation();
  next.revision++;
  patch.trainerPathState = next;
  patch.eligibleTrainerTier = eligibleTier(levelForXP(profile.totalXP));
  patch.ownedBreedIds = [...new Set([...(profile.ownedBreedIds || []), ...owned])];
  return { patch, grants };
}
return { config, LEADERBOARD_UNLOCK_TIER, STARTERS, validateConfig, eligibleTier, breedTier, starterPath, levelForXP, openingPool, ownedIds, graduationClass, transition };
}
// A stable reference keeps existing app imports in sync after startup hydration.
const config = { ...freeze(JSON.parse(JSON.stringify(bundledConfig))) };
const rules = createTrainerPathRules(config);
function installTrainerPathConfig(next) {
  validateConfig(next);
  const frozen = freeze(JSON.parse(JSON.stringify(next)));
  Object.keys(config).forEach(key => { delete config[key]; });
  Object.assign(config, frozen);
  rules.STARTERS.splice(0, rules.STARTERS.length, ...Object.values(config.paths).flatMap(p => p.starters));
}
module.exports = { ...rules, createTrainerPathRules, installTrainerPathConfig };
