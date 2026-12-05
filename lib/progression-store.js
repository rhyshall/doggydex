import { absentCollectionUpdate } from './quiz-exploration';
import { currentTrainerQuiz, saveTrainerAnswer, finishTrainerQuiz } from './trainer-path-store';
import breedProgressRanks from '../data/breed-progress-ranks.json';
import { getPersonalizedRanks } from './personalized-progression';
import {
  collection,
  arrayRemove,
  doc,
  getDocs,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';

import { db } from './firebase-services';
import { calculateCollectionUpdate, getStreakBonusXP, getStarterBonusXP, getTierUnlocks, xpRequiredForLevel } from './progression-rules';

export { xpRequiredForLevel };

export const XP_REWARDS = Object.freeze({
  CORRECT_ANSWER: 10,
  DAILY_QUIZ: 25,
  NEW_BREED: 25,
  NEW_COAT: 15,
});

const breedCountsByRank = Object.values(breedProgressRanks).reduce((counts, level) => {
  counts[level] = (counts[level] || 0) + 1;
  return counts;
}, {});

export const TRAINER_RANKS = Object.freeze([
  { minLevel: 1, name: 'Puppy Trainee', emoji: '🐾' },
  { minLevel: 5, name: 'Treat Pouch Apprentice', emoji: '🦴' },
  { minLevel: 9, name: 'Certified Belly-Rub Technician', emoji: '🤝' },
  { minLevel: 14, name: 'Dog Walker', emoji: '🐕' },
  { minLevel: 19, name: 'Kennel Assistant', emoji: '🏠' },
  { minLevel: 24, name: 'Unlicensed Barkitect', emoji: '👷' },
  { minLevel: 28, name: 'Chief Treat Officer', emoji: '\u{1F9B4}' },
  { minLevel: 32, name: 'Dog Trainer', emoji: '🐕‍🦺' },
  { minLevel: 36, name: 'Dog Detective', emoji: '🔎' },
  { minLevel: 40, name: 'Supreme Dog Park Supervisor', emoji: '\u{1F333}' },
  { minLevel: 44, name: 'Senior Snoopervisor', emoji: '🕵️' },
  { minLevel: 48, name: 'Director of Barketing', emoji: '💼' },
  { minLevel: 52, name: 'Furensic Mastermind', emoji: '🔎' },
  { minLevel: 56, name: 'Sherlock Bones', emoji: '🔎' },
  { minLevel: 62, name: 'Canine Connoisseur', emoji: '🐶' },
  { minLevel: 67, name: 'Canine Virtuoso', emoji: '🏅' },
  { minLevel: 72, name: 'Canine Elite', emoji: '⭐' },
  { minLevel: 77, name: 'The Furminator', emoji: '🦾' },
  { minLevel: 82, name: 'The Bark Knight', emoji: '🛡️' },
  { minLevel: 90, name: 'Alpha of the Pack', emoji: '🐺' },
  { minLevel: 100, name: 'Top Dog', emoji: '⭐' },
  { minLevel: 110, name: 'DoggyDex Champion', emoji: '🏆' },
  { minLevel: 130, name: 'DoggyDex Legend', emoji: '👑' },
  { minLevel: 150, name: 'DoggyDex Wizard', emoji: '🧙' },
  { minLevel: 175, name: 'DoggyDex Grandmaster', emoji: '🏅' },
  { minLevel: 200, name: 'DoggyDex Mythic', emoji: '✨' },
  { minLevel: 225, name: 'DoggyDex Immortal', emoji: '☀️' },
  { minLevel: 250, name: 'DoggyDex Eternal', emoji: '♾️' },
].map((rank) => ({
  ...rank,
  newBreedCount: breedCountsByRank[rank.minLevel] || 0,
  allBreedsEligible: rank.minLevel === Math.max(...Object.values(breedProgressRanks)),
})));

export function getTrainerRankUps(previousLevel, nextLevel, profile) {
  const fromLevel = Math.max(1, Math.floor(Number(previousLevel) || 1));
  const toLevel = Math.max(fromLevel, Math.floor(Number(nextLevel) || fromLevel));
  const ranks = profile ? Object.values(getPersonalizedRanks(profile)) : Object.values(breedProgressRanks);
  return TRAINER_RANKS.filter((rank) => rank.minLevel > fromLevel && rank.minLevel <= toLevel).map(rank => ({
    ...rank,
    newBreedCount: ranks.filter(level => level === rank.minLevel).length,
    allBreedsEligible: rank.minLevel === Math.max(...ranks),
  }));
}

export function getTrainerRank(level) {
  return [...TRAINER_RANKS]
    .reverse()
    .find((rank) => level >= rank.minLevel)?.name || TRAINER_RANKS[0].name;
}

export function getNextTrainerRank(level) {
  return TRAINER_RANKS.find((rank) => rank.minLevel > level) || null;
}

export function getLevelProgress(totalXP = 0) {
  const normalizedTotalXP = Math.max(0, Math.floor(Number(totalXP) || 0));
  let level = 1;
  let levelStartXP = 0;
  let nextLevelCost = xpRequiredForLevel(level);

  while (normalizedTotalXP >= levelStartXP + nextLevelCost) {
    levelStartXP += nextLevelCost;
    level += 1;
    nextLevelCost = xpRequiredForLevel(level);
  }

  const currentLevelXP = normalizedTotalXP - levelStartXP;

  return {
    totalXP: normalizedTotalXP,
    level,
    rank: getTrainerRank(level),
    currentLevelXP,
    xpForNextLevel: nextLevelCost,
    xpRemaining: nextLevelCost - currentLevelXP,
    levelStartXP,
    nextLevelTotalXP: levelStartXP + nextLevelCost,
    percentage: Math.min(100, Math.round((currentLevelXP / nextLevelCost) * 100)),
  };
}

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeCoatIds(availableCoatIds) {
  return [...new Set(
    (Array.isArray(availableCoatIds) ? availableCoatIds : [])
      .map((coatId) => String(coatId ?? '').trim())
      .filter(Boolean)
  )];
}

function updateRecentCoatUnlocks(previousUnlocks, newlyUnlockedCoats, breedId) {
  const previous = (Array.isArray(previousUnlocks) ? previousUnlocks : [])
    .map((entry) => {
      if (typeof entry === 'string') return { coatId: entry, breedId: '' };
      return {
        coatId: String(entry?.coatId ?? '').trim(),
        breedId: String(entry?.breedId ?? '').trim(),
      };
    })
    .filter(({ coatId }) => coatId);
  const additions = newlyUnlockedCoats.map((coatId) => ({
    coatId: String(coatId),
    breedId,
  }));
  const seen = new Set();

  return [...additions.reverse(), ...previous]
    .filter(({ coatId }) => {
      if (seen.has(coatId)) return false;
      seen.add(coatId);
      return true;
    })
    .slice(0, 20);
}

// One-time onboarding grants reuse collection rules/schema without recording a
// correct answer or granting XP, leaderboard points, streaks, or daily rewards.
export function grantDiscoveryCoats(transaction, uid, breed, coatIds, previous = {}) {
  let unlockedCoats = previous.unlockedCoats || [];
  let discovered = previous.discovered === true;
  let completed = previous.completed === true;
  const granted = [];
  for (const coatId of coatIds) {
    const update = calculateCollectionUpdate({
      wasDiscovered: discovered, wasMarkedComplete: completed,
      previousUnlockedCoats: unlockedCoats, availableCoatIds: breed.coats.map(coat => coat.id), answeredCoatId: coatId,
    });
    unlockedCoats = update.unlockedCoats;
    completed = update.isComplete;
    discovered = true;
    granted.push(...update.newlyUnlockedCoats);
  }
  transaction.set(doc(db, 'users', uid, 'breedProgress', breed.id), {
    breedId: breed.id, breedName: breed.name, discovered, unlockedCoats, completed,
    firstDiscoveredAt: previous.firstDiscoveredAt ?? serverTimestamp(),
    ...(completed && !previous.completed ? { completedAt: serverTimestamp() } : {}),
  }, { merge: true });
  return granted;
}

export async function recordCorrectAnswer({
  uid,
  breedId,
  breedName,
  availableCoatIds,
  answeredCoatId,
  correctStreak,
  isFirstAttempt = true,
  isAbsent = false,
  answerId,
  trainerSession = currentTrainerQuiz(uid),
}) {
  if (!uid || !breedId) {
    throw new Error('A signed-in user and breed are required to record progression.');
  }

  if (trainerSession) {
    const reward = await saveTrainerAnswer({ uid, breedId, breedName, availableCoatIds, answeredCoatId, correctStreak, isFirstAttempt, isAbsent, answerId, trainerSession });
    return { ...reward, rank: getLevelProgress(reward.totalXP).rank, rankUps: getTrainerRankUps(reward.previousLevel, reward.level, { onboarding: { firstDiscoveryVersion: 3 }, selectedTrainerPath: trainerSession.selectedTrainerPath }) };
  }
  const normalizedBreedId = String(breedId).trim();
  const coatIds = normalizeCoatIds(availableCoatIds);
  const normalizedAnsweredCoatId = String(answeredCoatId ?? '').trim();
  const userRef = doc(db, 'users', uid);
  const breedRef = doc(db, 'users', uid, 'breedProgress', normalizedBreedId);
  const receiptRef = answerId ? doc(db, 'users', uid, 'quizAnswerReceipts', answerId) : null;

  return runTransaction(db, async (transaction) => {
    const [userSnapshot, breedSnapshot, receiptSnapshot] = await Promise.all([
      transaction.get(userRef),
      transaction.get(breedRef),
      receiptRef ? transaction.get(receiptRef) : null,
    ]);
    if (receiptSnapshot?.exists()) return { ...receiptSnapshot.data().result, duplicate: true };

    const userData = userSnapshot.exists() ? userSnapshot.data() : {};
    // Keep retries of the same answer idempotent, including transaction races.
    const recentAnswerIds = Array.isArray(userData.recentQuizAnswerIds) ? userData.recentQuizAnswerIds : [];
    if (answerId && recentAnswerIds.includes(answerId)) return { duplicate: true };
    const breedData = breedSnapshot.exists() ? breedSnapshot.data() : {};
    const wasDiscovered = breedData.discovered === true;
    const previousTimesCorrect = Math.max(0, Number(breedData.timesCorrect) || 0);
    const timesCorrect = previousTimesCorrect + 1;
    const collectionUpdate = isAbsent ? absentCollectionUpdate(breedData) : calculateCollectionUpdate({
      wasDiscovered,
      wasMarkedComplete: breedData.completed === true,
      previousUnlockedCoats: breedData.unlockedCoats,
      availableCoatIds: coatIds,
      answeredCoatId: normalizedAnsweredCoatId,
      allowNewBreedDiscovery: isFirstAttempt === true,
    });
    const { isNewBreed, newlyUnlockedCoats, unlockedCoats, isComplete, didCompleteBreed } = collectionUpdate;
    const streakBonusXP = getStreakBonusXP(correctStreak);
    const streakBonusAwarded = streakBonusXP > 0;
    const starterBonusXP = isAbsent ? 0 : getStarterBonusXP(userData, normalizedBreedId);

    const xpAwarded = XP_REWARDS.CORRECT_ANSWER
      + (isNewBreed ? XP_REWARDS.NEW_BREED : 0)
      + newlyUnlockedCoats.length * XP_REWARDS.NEW_COAT
      + streakBonusXP + starterBonusXP;

    const previousTotalXP = Math.max(0, Number(userData.totalXP) || 0);
    const totalXP = previousTotalXP + xpAwarded;
    const previousLevel = getLevelProgress(previousTotalXP).level;
    const levelProgress = getLevelProgress(totalXP);
    const rankUps = getTrainerRankUps(previousLevel, levelProgress.level, userData);
    const tierUnlocks = getTierUnlocks(previousLevel, levelProgress.level, getPersonalizedRanks(userData));
    const recentlyUnlockedCoats = updateRecentCoatUnlocks(
      userData.recentlyUnlockedCoats,
      newlyUnlockedCoats,
      normalizedBreedId,
    );

    transaction.set(userRef, {
      totalXP,
      level: levelProgress.level,
      trainerRank: levelProgress.rank,
      progressionUpdatedAt: serverTimestamp(),
      ...(tierUnlocks.length ? { unseenTierUnlocks: [...new Set([...(userData.unseenTierUnlocks || []), ...tierUnlocks.map((tier) => tier.unlockLevel)])] } : {}),
      ...(answerId ? { recentQuizAnswerIds: [...recentAnswerIds, answerId].slice(-100) } : {}),
      ...(newlyUnlockedCoats.length ? { recentlyUnlockedCoats } : {}),
    }, { merge: true });

    if (!isAbsent) transaction.set(breedRef, {
      breedId: normalizedBreedId,
      breedName: breedName || breedData.breedName || normalizedBreedId,
      discovered: wasDiscovered || isNewBreed,
      unlockedCoats,
      completed: isComplete,
      timesCorrect,
      ...(wasDiscovered || isNewBreed ? {
        firstDiscoveredAt: breedData.firstDiscoveredAt ?? serverTimestamp(),
      } : {}),
      lastCorrectAt: serverTimestamp(),
      ...(didCompleteBreed ? { completedAt: serverTimestamp() } : {}),
    }, { merge: true });

    const result = {
      xpAwarded,
      totalXP,
      previousLevel,
      level: levelProgress.level,
      rank: levelProgress.rank,
      didLevelUp: levelProgress.level > previousLevel,
      rankUps,
      tierUnlocks,
      isNewBreed,
      newlyUnlockedCoats,
      unlockedCoats,
      isComplete,
      didCompleteBreed,
      timesCorrect,
      streakBonusAwarded,
      streakBonusXP,
      starterBonusXP,
    };
    if (receiptRef) transaction.set(receiptRef, { result, awardedAt: serverTimestamp() });
    return result;
  });
}

export async function awardDailyQuizCompletion(uid, date = new Date(), trainerSession = currentTrainerQuiz(uid), expectedCorrectCount, completionId) {
  if (!uid) return null;

  if (trainerSession) {
    const reward = await finishTrainerQuiz(uid, trainerSession, expectedCorrectCount);
    return { ...reward, rank: getLevelProgress(reward.totalXP).rank, rankUps: getTrainerRankUps(reward.previousLevel, reward.level, { onboarding: { firstDiscoveryVersion: 3 }, selectedTrainerPath: trainerSession.selectedTrainerPath }) };
  }
  const dateKey = getLocalDateKey(date);
  const userRef = doc(db, 'users', uid);
  const receiptRef = doc(db, 'users', uid, 'quizAnswerReceipts', `daily:${dateKey}`);

  return runTransaction(db, async (transaction) => {
    const [userSnapshot, receiptSnapshot] = await Promise.all([transaction.get(userRef), transaction.get(receiptRef)]);
    if (receiptSnapshot.exists()) return completionId && receiptSnapshot.data().completionId === completionId
      ? receiptSnapshot.data().result : { awarded: false, xpAwarded: 0 };
    const userData = userSnapshot.exists() ? userSnapshot.data() : {};

    if (userData.lastDailyQuizBonusDate === dateKey) {
      if (userData.onboarding?.version === 1 && !userData.onboarding.hasCompletedFirstQuiz) {
        transaction.set(userRef, { onboarding: { hasCompletedFirstQuiz: true, completedAt: serverTimestamp() } }, { merge: true });
      }
      const result = { awarded: false, xpAwarded: 0 };
      transaction.set(receiptRef, { result, completionId: completionId || null, awardedAt: serverTimestamp() });
      return result;
    }

    const previousTotalXP = Math.max(0, Number(userData.totalXP) || 0);
    const totalXP = previousTotalXP + XP_REWARDS.DAILY_QUIZ;
    const previousLevel = getLevelProgress(previousTotalXP).level;
    const levelProgress = getLevelProgress(totalXP);
    const rankUps = getTrainerRankUps(previousLevel, levelProgress.level, userData);
    const tierUnlocks = getTierUnlocks(previousLevel, levelProgress.level, getPersonalizedRanks(userData));

    transaction.set(userRef, {
      totalXP,
      level: levelProgress.level,
      trainerRank: levelProgress.rank,
      lastDailyQuizBonusDate: dateKey,
      lastQuizCompletedAt: serverTimestamp(),
      progressionUpdatedAt: serverTimestamp(),
      ...(tierUnlocks.length ? { unseenTierUnlocks: [...new Set([...(userData.unseenTierUnlocks || []), ...tierUnlocks.map((tier) => tier.unlockLevel)])] } : {}),
      ...(userData.onboarding?.version === 1 ? { onboarding: { hasCompletedFirstQuiz: true, completedAt: serverTimestamp() } } : {}),
    }, { merge: true });

    const result = {
      awarded: true,
      xpAwarded: XP_REWARDS.DAILY_QUIZ,
      totalXP,
      previousLevel,
      level: levelProgress.level,
      rank: levelProgress.rank,
      didLevelUp: levelProgress.level > previousLevel,
      rankUps,
      tierUnlocks,
    };
    transaction.set(receiptRef, { result, completionId: completionId || null, awardedAt: serverTimestamp() });
    return result;
  });
}

export async function loadBreedProgress(uid) {
  if (!uid) return [];

  const snapshot = await getDocs(collection(db, 'users', uid, 'breedProgress'));
  return snapshot.docs.map((breedDoc) => ({ id: breedDoc.id, ...breedDoc.data() }));
}

// Presentation-only acknowledgement; never changes rank or discovery.
export async function markTierViewed(uid, unlockLevel) {
  if (!uid || !Number.isInteger(unlockLevel)) return;
  await updateDoc(doc(db, "users", uid), { unseenTierUnlocks: arrayRemove(unlockLevel) });
}
