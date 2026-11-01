// Presentation only: reward amounts and persistence remain in progression rules.
export const POINTS_DELAY = 250;
export const POINTS_DURATION = 530;
export const CORRECT_FEEDBACK_DURATION = POINTS_DELAY + POINTS_DURATION;
export const STREAK_CELEBRATION_DELAY = 30;
export const STREAK_REWARD_DURATION = 1800;
export const COAT_REWARD_DURATION = 1300;
// Retained for tutorial previews using the shared point animation.
export const STREAK_POINTS_DELAY = POINTS_DELAY;
export function discoveredCoatName(reward, variants) {
  if (!shouldShowCoatFeedback(reward)) return '';
  return [...new Set(reward.newlyUnlockedCoats.map(id =>
    variants.find(variant => String(variant.id) === String(id))?.coatDisplayName?.trim()
  ).filter(Boolean))].join(' · ');
}
export function shouldShowCoatFeedback(reward) {
  return !reward.duplicate && !reward.isNewBreed && !reward.didCompleteBreed
    && Boolean(reward.newlyUnlockedCoats?.length);
}
