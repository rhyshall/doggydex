// Presentation only: the progression transaction supplies both level values.
export function getLevelUpFeedbackLevels(reward) {
  if (!reward?.didLevelUp || reward.duplicate) return [];
  const { previousLevel, level } = reward;
  if (!Number.isInteger(previousLevel) || !Number.isInteger(level) || previousLevel < 1 || level <= previousLevel) return [];
  return Array.from({ length: level - previousLevel }, (_, index) => previousLevel + index + 1);
}
