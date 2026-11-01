const { config } = require('./trainer-path-rules');
const { getPersonalizedTier, getPersonalizedUnlockLevel } = require('./personalized-progression');
function confirmedQuizUnlockLevel(breedId, profile, fallback) {
  if (profile?.onboarding?.firstDiscoveryVersion === 3) {
    const tier = getPersonalizedTier(breedId, profile);
    if (tier !== 1 && !profile.trainerPathState?.processedTiers?.includes(tier)) return null;
  }
  return getPersonalizedUnlockLevel(breedId, profile, fallback);
}
// A saved profile can establish that no tier work is pending before answer one.
function reconciledQuizTier(uid, profile, tier) {
  const state = profile?.trainerPathState;
  if (!uid || !Number.isInteger(tier) || tier < 1 || state?.version !== 3 || state.progressionRevision !== config.progressionRevision || state.stage !== 'complete' || state.pending) return null;
  const processed = new Set(state.processedTiers || []);
  for (let number = 1; number <= tier; number++) if (!processed.has(number)) return null;
  return { uid, tier };
}
module.exports = { reconciledQuizTier, confirmedQuizUnlockLevel };
