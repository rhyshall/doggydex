// Prefer the server-confirmed personal record, including pre-leaderboard runs.
// Older receipts retain their original eligible competitive record behavior.
export function quizPersonalBest(reward = {}) {
  if (Number.isFinite(reward.personalHighScore)) return {
    highScore: reward.personalHighScore,
    isNewHighScore: reward.isNewPersonalHighScore === true,
  };
  return {
    highScore: reward.eligible ? reward.highScore || 0 : null,
    isNewHighScore: reward.eligible === true && reward.isNewHighScore === true,
  };
}
