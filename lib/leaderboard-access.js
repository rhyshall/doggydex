const { config, LEADERBOARD_UNLOCK_TIER, levelForXP } = require('./trainer-path-rules');
const { xpRequiredForLevel } = require('./progression-rules');

function leaderboardAccess({ profile, loading, error }) {
  const requiredTier = LEADERBOARD_UNLOCK_TIER;
  const requiredLevel = config.unlockLevels[requiredTier - 1];
  const requiredXP = Array.from({ length: requiredLevel - 1 }, (_, i) => xpRequiredForLevel(i + 1)).reduce((a, b) => a + b, 0);
  const requirement = { requiredTier, requiredLevel, requiredXP };
  if (loading) return { ...requirement, status: 'loading' };
  if (error || !profile) return { ...requirement, status: 'error' };
  if (profile.leaderboardEligible === true) return { ...requirement, status: 'unlocked' };
  if (typeof profile.totalXP !== 'number' || !Number.isFinite(profile.totalXP) || profile.totalXP < 0) return { ...requirement, status: 'error' };
  const level = levelForXP(profile.totalXP);
  // Never label an eligible player's pending/unavailable access as locked.
  if (level >= requiredLevel) return { ...requirement, status: 'error' };
  return { ...requirement, status: 'locked', level, totalXP: profile.totalXP, percentage: Math.min(100, profile.totalXP / requiredXP * 100) };
}
module.exports = { leaderboardAccess };
