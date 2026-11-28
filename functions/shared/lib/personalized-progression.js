const defaultRules = require('./trainer-path-rules');
const base = require('../data/opening-breed-tiers.json');
const legacyRanks = require('../data/breed-progress-ranks.json');
function createPersonalizedProgression({ config: pathConfig, breedTier }) {

function usesOpeningProgression(profile) {
  return [2, 3].includes(profile?.onboarding?.firstDiscoveryVersion);
}

function getPersonalizedTier(breedId, profile) {
  if (profile?.onboarding?.firstDiscoveryVersion === 3) {
    const regular = breedTier(profile.selectedTrainerPath, breedId);
    const wildcard = Object.entries(profile.trainerPathState?.wildcardAssignments || {}).find(([, id]) => id === breedId);
    return regular ?? (wildcard ? Number(wildcard[0]) : null);
  }
  if (!usesOpeningProgression(profile)) return null;
  if (profile.firstDiscovery?.breedId === breedId) return 1;
  return base.breeds[breedId] ?? profile.starterTierAssignments?.[breedId] ?? null;
}

function getPersonalizedUnlockLevel(breedId, profile, fallback = legacyRanks[breedId] ?? null) {
  if (profile?.onboarding?.firstDiscoveryVersion === 3) { const tier = getPersonalizedTier(breedId, profile); return tier ? pathConfig.unlockLevels[tier - 1] : null; }
  if (!usesOpeningProgression(profile)) return fallback;
  const tier = getPersonalizedTier(breedId, profile);
  return tier ? base.unlockLevels[tier - 1] ?? null : null;
}

function getPersonalizedRanks(profile) {
  if (profile?.onboarding?.firstDiscoveryVersion === 3) return Object.fromEntries(Object.keys(pathConfig.breeds).map(id => [id, getPersonalizedUnlockLevel(id, profile)]));
  if (!usesOpeningProgression(profile)) return legacyRanks;
  return Object.fromEntries([...new Set([...Object.keys(base.breeds), ...Object.keys(profile.starterTierAssignments || {}), profile.firstDiscovery?.breedId])]
    .filter(Boolean)
    .map(id => [id, getPersonalizedUnlockLevel(id, profile)]));
}

function getIndividuallyEligibleBreedIds(profile, records = []) {
  return [...new Set([
    ...records.filter(record => record.discovered === true || record.unlockedCoats?.length > 0).map(record => record.breedId || record.id),
    ...(profile?.openingDiscoveryBreedIds || []),
    ...(profile?.ownedBreedIds || []),
    ...(profile?.preservedQuizBreedIds || []),
    ...(profile?.trainerPathState?.legendaryAvailableBreedIds || []),
    profile?.firstDiscovery?.breedId,
    // Preserve already-granted legacy Adventurer rewards only for old accounts.
    ...(!usesOpeningProgression(profile) && profile?.trainerStyle === 'adventurer' ? profile.adventurerBreedIds || [] : []),
  ].filter(Boolean))];
}

return { usesOpeningProgression, getPersonalizedTier, getPersonalizedUnlockLevel, getPersonalizedRanks, getIndividuallyEligibleBreedIds };
}
module.exports = { ...createPersonalizedProgression(defaultRules), createPersonalizedProgression };
