import { getLevelProgress, getNextTrainerRank, TRAINER_RANKS } from './progression-store';
import { xpRequiredForLevel } from './progression-rules';
import dogBreeds from '../data/dog-breeds.json';
import { getUtcWeekKey } from './leaderboard-store';
import { resolveProfilePhotoURL } from './profile-photo';
import { TRAINER_STYLES } from './first-discovery-rules';

const metric = value => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
const answerCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const profileDate = value => value?.toDate?.() || (typeof value === 'number' ? new Date(value) : null);

// Explicit display fields only: account email and sign-in details stay off profiles.
export function getTrainerProfile(data = {}, date = new Date()) {
  const totalXP = metric(data.totalXP);
  const progress = getLevelProgress(totalXP);
  const nextRank = getNextTrainerRank(progress.level);
  const currentRank = [...TRAINER_RANKS].reverse().find(rank => progress.level >= rank.minLevel);
  const xpAtLevel = level => Array.from({ length: level - 1 }, (_, i) => xpRequiredForLevel(i + 1)).reduce((sum, xp) => sum + xp, 0);
  const rankStartXP = xpAtLevel(currentRank.minLevel);
  const rankGoalXP = nextRank ? xpAtLevel(nextRank.minLevel) : totalXP;
  const firstBreed = dogBreeds.breeds.find(breed => breed.breed_id === data.firstDiscovery?.breedId);
  const firstCoat = firstBreed?.coats?.find(coat => coat.coat_name === data.firstDiscovery?.coatId || String(coat.coat_id) === String(data.firstDiscovery?.coatId));
  const firstDiscoveryDate = profileDate(data.firstDiscovery?.chosenAt);
  const joined = data.createdAt || data.created_at;
  const joinedDate = profileDate(joined);
  const correctAnswers = answerCount(data.quizStats?.correctAnswers);
  const totalAnswers = answerCount(data.quizStats?.totalAnswers);
  // Older correct-only history cannot be divided by newer answer totals.
  // Profiles with complete history may use the ordinary correct/total pair.
  const accuracyCorrect = answerCount(data.quizStats?.trackedCorrectAnswers)
    ?? (data.quizStats?.historicalAccuracyUnavailable === true ? null : correctAnswers);
  const quizAccuracy = totalAnswers === 0 ? 0
    : totalAnswers != null && accuracyCorrect != null && accuracyCorrect <= totalAnswers
      ? Math.round(accuracyCorrect / totalAnswers * 100) : null;
  return {
    username: String(data.username || data.displayName || 'Trainer').trim() || 'Trainer',
    photoURL: resolveProfilePhotoURL(data),
    joinedDate: joinedDate instanceof Date && Number.isFinite(joinedDate.getTime()) ? joinedDate : null,
    totalXP,
    correctAnswers,
    quizAccuracy,
    accuracyStartedAt: profileDate(data.quizStats?.startedAt),
    historicalAccuracyUnavailable: data.quizStats?.historicalAccuracyUnavailable === true,
    leaderboardEligible: data.leaderboardEligible === true,
    highScore: data.leaderboardEligible ? metric(data.competitiveRecords?.highScore) : 0,
    weeklyHighScore: data.leaderboardEligible && data.competitiveRecords?.weeklyScoreWeek === getUtcWeekKey(date) ? metric(data.competitiveRecords?.weeklyHighScore) : 0,
    bestStreak: data.leaderboardEligible ? metric(data.competitiveRecords?.bestStreak) : 0,
    progress,
    nextRank,
    rankPercentage: nextRank ? Math.min(100, Math.max(0, (totalXP - rankStartXP) / (rankGoalXP - rankStartXP) * 100)) : 100,
    rankXPRemaining: Math.max(0, rankGoalXP - totalXP),
    firstDiscoveryDate: firstDiscoveryDate instanceof Date && Number.isFinite(firstDiscoveryDate.getTime()) ? firstDiscoveryDate : null,
    firstDiscoveryImage: firstCoat?.img_filename || null,
    firstDiscoveryName: data.firstDiscovery?.breedName || firstBreed?.breed || null,
    firstDiscoveryCoatName: firstCoat?.color_name || null,
    trainerStyle: TRAINER_STYLES[data.trainerStyle] || null,
    graduatedTrainerClass: data.trainerPathState?.graduation?.status === 'celebrated'
      ? TRAINER_STYLES[data.trainerPathState.graduation.trainerClass]?.name || null : null,
  };
}
