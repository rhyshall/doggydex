import {
  collection,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';

import { db } from './firebase-services';
import { resolveProfilePhotoURL } from './profile-photo';

const USERS_COLLECTION = 'users';
const LEADERBOARD_LIMIT = 50;

export const LEADERBOARD_CATEGORIES = Object.freeze({
  weekly: { label: 'Weekly', field: 'weeklyHighScore', suffix: '' },
  allTime: { label: 'All-Time', field: 'highScore', suffix: '' },
  xp: { label: 'XP', field: 'totalXP', suffix: ' XP' },
  streak: { label: 'Streak', field: 'bestStreak', suffix: '' },
});

export function getUtcWeekKey(date = new Date()) {
  const utcDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const daysSinceMonday = (utcDate.getUTCDay() + 6) % 7;
  utcDate.setUTCDate(utcDate.getUTCDate() - daysSinceMonday);
  return utcDate.toISOString().slice(0, 10);
}

function normalizeMetric(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

function toLeaderboardEntry(snapshot, field, currentWeek) {
  const data = snapshot.data() || {};
  const weeklyIsCurrent = data.weeklyScoreWeek === currentWeek;
  return {
    uid: snapshot.id,
    username: String(data.username || data.displayName || 'Trainer').trim() || 'Trainer',
    photoURL: resolveProfilePhotoURL(data),
    totalXP: normalizeMetric(data.totalXP),
    value: field === 'weeklyHighScore' && !weeklyIsCurrent ? 0 : normalizeMetric(data[field]),
  };
}

export async function recordQuizLeaderboardResult(uid, score, gameBestStreak, date = new Date()) {
  if (!uid) return null;

  const currentScore = normalizeMetric(score);
  const currentBestStreak = normalizeMetric(gameBestStreak);
  const currentWeek = getUtcWeekKey(date);
  const userRef = doc(db, USERS_COLLECTION, uid);

  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(userRef);
    const data = snapshot.exists() ? snapshot.data() : {};
    const previousHighScore = normalizeMetric(data.highScore);
    const previousBestStreak = normalizeMetric(data.bestStreak);
    const isCurrentWeek = data.weeklyScoreWeek === currentWeek;
    const previousWeeklyHighScore = isCurrentWeek ? normalizeMetric(data.weeklyHighScore) : 0;
    const updates = {};

    if (currentScore > previousHighScore) updates.highScore = currentScore;
    if (!isCurrentWeek) {
      updates.weeklyScoreWeek = currentWeek;
      updates.weeklyHighScore = currentScore;
    } else if (currentScore > previousWeeklyHighScore) {
      updates.weeklyHighScore = currentScore;
    }
    if (currentBestStreak > previousBestStreak) updates.bestStreak = currentBestStreak;

    if (Object.keys(updates).length) {
      transaction.set(userRef, {
        ...updates,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    }

    return {
      previousHighScore,
      highScore: Math.max(previousHighScore, currentScore),
      isNewHighScore: currentScore > previousHighScore,
      weeklyHighScore: Math.max(previousWeeklyHighScore, currentScore),
      bestStreak: Math.max(previousBestStreak, currentBestStreak),
      weekKey: currentWeek,
      didWrite: Object.keys(updates).length > 0,
    };
  });
}

export async function loadLeaderboard(categoryKey, currentUid) {
  const category = LEADERBOARD_CATEGORIES[categoryKey] || LEADERBOARD_CATEGORIES.weekly;
  const currentWeek = getUtcWeekKey();
  const usersRef = collection(db, USERS_COLLECTION);
  const constraints = [];

  if (categoryKey === 'weekly') constraints.push(where('weeklyScoreWeek', '==', currentWeek));
  constraints.push(orderBy(category.field, 'desc'), orderBy(documentId(), 'asc'), limit(LEADERBOARD_LIMIT));

  const [leaderboardSnapshot, currentUserSnapshot] = await Promise.all([
    getDocs(query(usersRef, ...constraints)),
    currentUid ? getDoc(doc(db, USERS_COLLECTION, currentUid)) : Promise.resolve(null),
  ]);
  const entries = leaderboardSnapshot.docs.map((snapshot, index) => ({
    ...toLeaderboardEntry(snapshot, category.field, currentWeek),
    rank: index + 1,
  }));
  const visibleCurrentUser = entries.find((entry) => entry.uid === currentUid) || null;
  let currentUser = visibleCurrentUser;

  if (!currentUser && currentUserSnapshot?.exists()) {
    currentUser = toLeaderboardEntry(currentUserSnapshot, category.field, currentWeek);
    if (currentUser.value > 0) {
      const rankConstraints = [];
      if (categoryKey === 'weekly') rankConstraints.push(where('weeklyScoreWeek', '==', currentWeek));
      rankConstraints.push(where(category.field, '>', currentUser.value), orderBy(category.field, 'desc'));
      const higherCount = await getCountFromServer(query(usersRef, ...rankConstraints));
      currentUser.rank = higherCount.data().count + 1;
    } else {
      currentUser.rank = null;
    }
  }

  return {
    category,
    currentWeek,
    entries,
    currentUser,
    currentUserIsVisible: Boolean(visibleCurrentUser),
  };
}
