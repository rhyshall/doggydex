function normalizeIds(values) {
  return [...new Set(
    (Array.isArray(values) ? values : [])
      .map((value) => String(value ?? '').trim())
      .filter(Boolean)
  )];
}

function getBreedProgressRank(breedData) {
  const configuredRank = Number(breedData?.progress_rank ?? breedData?.progressRank);
  if (Number.isFinite(configuredRank) && configuredRank >= 1) {
    return Math.floor(configuredRank);
  }
  return null;
}

function isBreedEligibleForLevel(progressRank, playerLevel) {
  if (!Number.isFinite(Number(progressRank)) || Number(progressRank) < 1) return false;
  const requiredLevel = Math.max(1, Math.floor(Number(progressRank) || 1));
  const currentLevel = Math.max(1, Math.floor(Number(playerLevel) || 1));
  return currentLevel >= requiredLevel;
}

function xpRequiredForLevel(level) {
  const offset = Math.max(1, Number(level) || 1) - 1;
  // Preserve the opening curve, with 10% more XP for level-ups 1 through 10.
  const earlyLevelAdjustment = Math.max(0, 25 - offset * 3);
  const baseCost = 225 + offset * 9 + earlyLevelAdjustment;
  return offset < 10 ? Math.round(baseCost * 1.1) : baseCost;
}

function getStreakBonusXP(streak) {
  if (!Number.isInteger(streak) || streak < 5) return 0;
  if (streak === 5) return 10;
  if (streak === 10) return 20;
  if (streak === 15) return 30;
  return streak >= 20 && streak % 5 === 0 ? 40 : 0;
}

function getOriginalStarterBreedId(profile) {
  const discovery = profile?.firstDiscovery;
  // Older accounts can have a first discovery without having chosen a starter.
  const recordedChoice = discovery?.isFirstDog === true
    || ([1, 2, 3].includes(profile?.onboarding?.firstDiscoveryVersion) && discovery?.chosenAt != null);
  return recordedChoice && typeof discovery?.breedId === 'string' && discovery.breedId.trim()
    ? discovery.breedId : null;
}

function getStarterBonusXP(profile, breedId) {
  const originalStarter = getOriginalStarterBreedId(profile);
  return originalStarter && originalStarter === breedId ? 10 : 0;
}

function getTierUnlocks(previousLevel, nextLevel, breedRanks) {
  const groups = new Map();
  Object.entries(breedRanks).forEach(([breedId, rank]) => {
    const level = Number(rank);
    if (!Number.isInteger(level) || level < 1) return;
    if (!groups.has(level)) groups.set(level, []);
    groups.get(level).push(breedId);
  });
  return [...groups].sort(([a], [b]) => a - b)
    .map(([unlockLevel, breedIds], index) => ({
      tierNumber: index + 1, unlockLevel, breedIds, total: breedIds.length,
    }))
    .filter((tier) => tier.unlockLevel > previousLevel && tier.unlockLevel <= nextLevel);
}

function calculateCollectionUpdate({
  wasDiscovered = false,
  wasMarkedComplete = false,
  previousUnlockedCoats = [],
  availableCoatIds = [],
  answeredCoatId,
  allowNewBreedDiscovery = true,
}) {
  const catalogCoatIds = normalizeIds(availableCoatIds);
  const previousCoats = normalizeIds(previousUnlockedCoats);
  // A retry can earn ordinary answer XP, but cannot reveal an unknown breed
  // through either its breed flag or an unlocked coat.
  if (!wasDiscovered && !allowNewBreedDiscovery) {
    return {
      isNewBreed: false, newlyUnlockedCoats: [], unlockedCoats: previousCoats,
      isComplete: wasMarkedComplete, didCompleteBreed: false,
    };
  }
  const answeredId = String(answeredCoatId ?? '').trim();
  const previousCoatSet = new Set(previousCoats);
  const wasAlreadyComplete = wasMarkedComplete
    || (catalogCoatIds.length > 0 && catalogCoatIds.every((coatId) => previousCoatSet.has(coatId)));
  const canCollectAnsweredCoat = answeredId
    && catalogCoatIds.includes(answeredId)
    && !previousCoatSet.has(answeredId);
  const unlockedCoats = canCollectAnsweredCoat
    ? [...previousCoats, answeredId]
    : previousCoats;
  const unlockedCoatSet = new Set(unlockedCoats);
  const isComplete = catalogCoatIds.length > 0
    && catalogCoatIds.every((coatId) => unlockedCoatSet.has(coatId));

  return {
    isNewBreed: !wasDiscovered,
    newlyUnlockedCoats: canCollectAnsweredCoat ? [answeredId] : [],
    unlockedCoats,
    isComplete,
    didCompleteBreed: isComplete && !wasAlreadyComplete,
  };
}

module.exports = {
  getOriginalStarterBreedId,
  getStarterBonusXP,
  getTierUnlocks,
  getStreakBonusXP,
  calculateCollectionUpdate,
  getBreedProgressRank,
  isBreedEligibleForLevel,
  xpRequiredForLevel,
};
