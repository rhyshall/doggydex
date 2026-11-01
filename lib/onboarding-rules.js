export const ONBOARDING_VERSION = 1;
export const ONBOARDING_FLAGS = Object.freeze([
  'hasSeenWelcome',
  'hasCompletedFirstQuiz',
  'hasSeenQuestionTutorial',
  'hasSeenXpTutorial',
  'hasSeenLivesTutorial',
  'hasSeenStreakTutorial',
  'hasSeenDiscoveryTutorial',
  'hasSeenRankTutorial',
]);

export function hasGameplayHistory(profile = {}) {
  return ['totalXP', 'highScore', 'weeklyHighScore', 'bestStreak'].some((key) => Number(profile[key]) > 0)
    || Number(profile.level) > 1
    || ['lastQuizCompletedAt', 'lastDailyQuizBonusDate', 'weeklyScoreWeek', 'progressionUpdatedAt'].some((key) => Boolean(profile[key]))
    || ['recentQuizAnswerIds', 'recentlyUnlockedCoats'].some((key) => profile[key]?.length > 0);
}

export function initialOnboardingState({ profileExists, profile = {}, hasLegacyProgress = false }) {
  // Missing flags are NOT proof of a new player. Even an old, empty profile is
  // exempt; only profile creation in this release can enroll a player.
  const eligible = !profileExists && !hasGameplayHistory(profile) && !hasLegacyProgress;
  return {
    version: ONBOARDING_VERSION,
    eligible,
    // Explicit enrollment only. Existing accounts with missing fields stay exempt.
    firstDiscoveryVersion: eligible ? 3 : 0,
    hasStartedFirstQuiz: !eligible,
    hasCompletedGuidedTutorial: !eligible,
    guidedTutorialCorrectAnswers: 0,
    ...Object.fromEntries(ONBOARDING_FLAGS.map((flag) => [flag, !eligible])),
  };
}

export function canShowTutorial(onboarding, flag) {
  return onboarding?.firstDiscoveryVersion !== 3 && ONBOARDING_FLAGS.includes(flag)
    && flag !== 'hasCompletedFirstQuiz'
    && onboarding?.version === ONBOARDING_VERSION
    && onboarding.eligible === true
    && onboarding[flag] !== true
    && (flag === 'hasSeenRankTutorial' || onboarding.hasCompletedFirstQuiz !== true);
}

export function canShowHomeWelcome({ uid, verifiedUsernameUid, isFocused, isLoading, isLaunchingQuiz, onboarding }) {
  return Boolean(uid && verifiedUsernameUid === uid && isFocused && !isLoading && !isLaunchingQuiz
    && canShowTutorial(onboarding, 'hasSeenWelcome'));
}

export function shouldShowFirstQuizCta(onboarding) {
  // Older enrolled profiles may have entered a quiz before the start flag existed.
  return onboarding?.firstDiscoveryVersion !== 3 && onboarding?.eligible === true
    && onboarding.hasStartedFirstQuiz !== true
    && onboarding.hasCompletedFirstQuiz !== true
    && onboarding.hasSeenQuestionTutorial !== true;
}

export function shouldOfferGuidedTutorial(onboarding) {
  return onboarding?.firstDiscoveryVersion !== 3 && onboarding?.eligible === true
    && onboarding.hasCompletedGuidedTutorial !== true
    && onboarding.hasCompletedFirstQuiz !== true;
}

export function guidedTutorialProgressPatch(previous, correctAnswers) {
  if (!Number.isInteger(correctAnswers) || correctAnswers < 0 || correctAnswers > 3) {
    throw new Error('Tutorial progress must be between zero and three correct answers.');
  }
  const count = Math.max(Math.min(3, Number(previous?.guidedTutorialCorrectAnswers) || 0), correctAnswers);
  return {
    guidedTutorialCorrectAnswers: count,
    ...(count >= 1 ? { hasSeenQuestionTutorial: true } : {}),
    ...(count >= 2 ? { hasSeenXpTutorial: true, hasSeenDiscoveryTutorial: true } : {}),
    ...(count === 3 ? { hasCompletedGuidedTutorial: true, hasSeenWelcome: true, hasSeenStreakTutorial: true } : {}),
  };
}
