import {
  collection,
  doc,
  getDocs,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';

import { db } from './firebase-services';
import { calculateCollectionUpdate, xpRequiredForLevel } from './progression-rules';

export { xpRequiredForLevel };

export const XP_REWARDS = Object.freeze({
  CORRECT_ANSWER: 10,
  DAILY_QUIZ: 25,
  TEN_ANSWER_STREAK: 50,
  NEW_BREED: 25,
  NEW_COAT: 15,
});

export const TRAINER_RANKS = Object.freeze([
  { minLevel: 1, name: 'Puppy Trainee', emoji: '🐾', newBreedCount: 16 },
  { minLevel: 3, name: 'Treat Pouch Apprentice', emoji: '🦴', newBreedCount: 9 },
  { minLevel: 5, name: 'Certified Belly-Rub Technician', emoji: '🤝', newBreedCount: 12 },
  { minLevel: 8, name: 'Dog Walker', emoji: '🐕', newBreedCount: 15 },
  { minLevel: 12, name: 'Kennel Assistant', emoji: '🏠', newBreedCount: 15 },
  { minLevel: 17, name: 'Dog Trainer', emoji: '🐕‍🦺', newBreedCount: 13 },
  { minLevel: 23, name: 'Dog Detective', emoji: '🔎', newBreedCount: 12 },
  { minLevel: 30, name: 'Senior Snoopervisor', emoji: '🕵️', newBreedCount: 11 },
  { minLevel: 37, name: 'Canine Connoisseur', emoji: '🐶', newBreedCount: 10 },
  { minLevel: 44, name: 'Breed Expert', emoji: '🎓', newBreedCount: 9 },
  { minLevel: 50, name: 'Master Breed Spotter', emoji: '🏅', newBreedCount: 7, allBreedsEligible: true },
  { minLevel: 60, name: 'Top Dog', emoji: '⭐', newBreedCount: 0 },
  { minLevel: 75, name: 'DoggyDex Champion', emoji: '🏆', newBreedCount: 0 },
]);

export function getTrainerRankUps(previousLevel, nextLevel) {
  const fromLevel = Math.max(1, Math.floor(Number(previousLevel) || 1));
  const toLevel = Math.max(fromLevel, Math.floor(Number(nextLevel) || fromLevel));
  return TRAINER_RANKS.filter((rank) => rank.minLevel > fromLevel && rank.minLevel <= toLevel);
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

export async function recordCorrectAnswer({
  uid,
  breedId,
  breedName,
  availableCoatIds,
  answeredCoatId,
  correctStreak,
}) {
  if (!uid || !breedId) {
    throw new Error('A signed-in user and breed are required to record progression.');
  }

  const normalizedBreedId = String(breedId).trim();
  const coatIds = normalizeCoatIds(availableCoatIds);
  const normalizedAnsweredCoatId = String(answeredCoatId ?? '').trim();
  const userRef = doc(db, 'users', uid);
  const breedRef = doc(db, 'users', uid, 'breedProgress', normalizedBreedId);

  return runTransaction(db, async (transaction) => {
    const [userSnapshot, breedSnapshot] = await Promise.all([
      transaction.get(userRef),
      transaction.get(breedRef),
    ]);

    const userData = userSnapshot.exists() ? userSnapshot.data() : {};
    const breedData = breedSnapshot.exists() ? breedSnapshot.data() : {};
    const wasDiscovered = breedData.discovered === true;
    const previousTimesCorrect = Math.max(0, Number(breedData.timesCorrect) || 0);
    const timesCorrect = previousTimesCorrect + 1;
    const collectionUpdate = calculateCollectionUpdate({
      wasDiscovered,
      wasMarkedComplete: breedData.completed === true,
      previousUnlockedCoats: breedData.unlockedCoats,
      availableCoatIds: coatIds,
      answeredCoatId: normalizedAnsweredCoatId,
    });
    const { isNewBreed, newlyUnlockedCoats, unlockedCoats, isComplete, didCompleteBreed } = collectionUpdate;
    const streakBonusAwarded = correctStreak > 0 && correctStreak % 10 === 0;

    const xpAwarded = XP_REWARDS.CORRECT_ANSWER
      + (isNewBreed ? XP_REWARDS.NEW_BREED : 0)
      + newlyUnlockedCoats.length * XP_REWARDS.NEW_COAT
      + (streakBonusAwarded ? XP_REWARDS.TEN_ANSWER_STREAK : 0);

    const previousTotalXP = Math.max(0, Number(userData.totalXP) || 0);
    const totalXP = previousTotalXP + xpAwarded;
    const previousLevel = getLevelProgress(previousTotalXP).level;
    const levelProgress = getLevelProgress(totalXP);
    const rankUps = getTrainerRankUps(previousLevel, levelProgress.level);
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
      ...(newlyUnlockedCoats.length ? { recentlyUnlockedCoats } : {}),
    }, { merge: true });

    transaction.set(breedRef, {
      breedId: normalizedBreedId,
      breedName: breedName || breedData.breedName || normalizedBreedId,
      discovered: true,
      unlockedCoats,
      completed: isComplete,
      timesCorrect,
      firstDiscoveredAt: wasDiscovered
        ? (breedData.firstDiscoveredAt ?? serverTimestamp())
        : serverTimestamp(),
      lastCorrectAt: serverTimestamp(),
      ...(didCompleteBreed ? { completedAt: serverTimestamp() } : {}),
    }, { merge: true });

    return {
      xpAwarded,
      totalXP,
      previousLevel,
      level: levelProgress.level,
      rank: levelProgress.rank,
      didLevelUp: levelProgress.level > previousLevel,
      rankUps,
      isNewBreed,
      newlyUnlockedCoats,
      unlockedCoats,
      isComplete,
      didCompleteBreed,
      timesCorrect,
      streakBonusAwarded,
    };
  });
}

export async function awardDailyQuizCompletion(uid, date = new Date()) {
  if (!uid) return null;

  const dateKey = getLocalDateKey(date);
  const userRef = doc(db, 'users', uid);

  return runTransaction(db, async (transaction) => {
    const userSnapshot = await transaction.get(userRef);
    const userData = userSnapshot.exists() ? userSnapshot.data() : {};

    if (userData.lastDailyQuizBonusDate === dateKey) {
      return { awarded: false, xpAwarded: 0 };
    }

    const previousTotalXP = Math.max(0, Number(userData.totalXP) || 0);
    const totalXP = previousTotalXP + XP_REWARDS.DAILY_QUIZ;
    const previousLevel = getLevelProgress(previousTotalXP).level;
    const levelProgress = getLevelProgress(totalXP);
    const rankUps = getTrainerRankUps(previousLevel, levelProgress.level);

    transaction.set(userRef, {
      totalXP,
      level: levelProgress.level,
      trainerRank: levelProgress.rank,
      lastDailyQuizBonusDate: dateKey,
      lastQuizCompletedAt: serverTimestamp(),
      progressionUpdatedAt: serverTimestamp(),
    }, { merge: true });

    return {
      awarded: true,
      xpAwarded: XP_REWARDS.DAILY_QUIZ,
      totalXP,
      previousLevel,
      level: levelProgress.level,
      rank: levelProgress.rank,
      didLevelUp: levelProgress.level > previousLevel,
      rankUps,
    };
  });
}

export async function loadBreedProgress(uid) {
  if (!uid) return [];

  const snapshot = await getDocs(collection(db, 'users', uid, 'breedProgress'));
  return snapshot.docs.map((breedDoc) => ({ id: breedDoc.id, ...breedDoc.data() }));
}
