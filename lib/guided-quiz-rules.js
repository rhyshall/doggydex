const GUIDED_QUESTION_COUNT = 3;
const { getStreakBonusXP } = require('./progression-rules');

const FIRST_STREAK_MILESTONE = Array.from({ length: 100 }, (_, index) => index + 1)
  .find((count) => getStreakBonusXP(count) > 0);

function getGuidedAnswerResult(correctAnswers, isCorrect) {
  const previous = Math.max(0, Math.min(GUIDED_QUESTION_COUNT, Math.floor(Number(correctAnswers) || 0)));
  const count = Math.min(GUIDED_QUESTION_COUNT, previous + (isCorrect ? 1 : 0));
  return { correctAnswers: count, streak: count, lives: 3, complete: count === GUIDED_QUESTION_COUNT };
}

function getGuidedQuestionMessage(correctAnswers) {
  // The prompt teaches the first tap inline; don't block the first question.
  return null;
}

function getGuidedResultMessage(count) {
  if (count === 1) return {
    title: 'Nice work!',
    body: 'Correct answers earn XP. Level up to meet more breeds.',
    compact: true, actionLabel: 'Next question',
  };
  if (count === 2) return {
    title: 'Collect every coat',
    body: 'Collect every coat to earn this breed’s trophy.',
    compact: true, actionLabel: 'Next question',
  };
  return {
    title: 'Keep your streak going 🔥',
    body: `Get ${FIRST_STREAK_MILESTONE} right in a row for +${getStreakBonusXP(FIRST_STREAK_MILESTONE)} bonus XP.`,
    demo: 'streak', compact: true, actionLabel: 'Finish practice',
  };
}

module.exports = { GUIDED_QUESTION_COUNT, FIRST_STREAK_MILESTONE, getGuidedAnswerResult, getGuidedQuestionMessage, getGuidedResultMessage };
