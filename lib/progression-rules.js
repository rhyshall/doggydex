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
  return 250 + (Math.max(1, Number(level) || 1) - 1) * 10;
}

function calculateCollectionUpdate({
  wasDiscovered = false,
  wasMarkedComplete = false,
  previousUnlockedCoats = [],
  availableCoatIds = [],
  answeredCoatId,
}) {
  const catalogCoatIds = normalizeIds(availableCoatIds);
  const previousCoats = normalizeIds(previousUnlockedCoats);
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
  calculateCollectionUpdate,
  getBreedProgressRank,
  isBreedEligibleForLevel,
  xpRequiredForLevel,
};
