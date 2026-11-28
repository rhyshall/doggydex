import { httpsCallable } from 'firebase/functions';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, functions } from './firebase-services';
import { createQuizSyncQueue } from './quiz-sync-queue';
import { futureDiscoverySync } from './future-discovery-store';
import { recordCorrectAnswer, awardDailyQuizCompletion } from './progression-store';

const diagnostic = event => {
  if (__DEV__) console.warn('Quiz synchronization', event);
};
export const quizStatsSync = createQuizSyncQueue({
  storage: AsyncStorage,
  storagePrefix: 'doggydex.quiz-stats-outbox.v1',
  getUid: () => auth.currentUser?.uid,
  shouldPresent: () => false,
  onDiagnostic: diagnostic,
  send: async operation => {
    if (auth.currentUser?.uid !== operation.uid) throw Error('Sign in to sync your saved quiz.');
    await httpsCallable(functions, 'recordQuizAttempt', { timeout: 15000 })({
      uid: operation.uid, answerId: operation.id, runId: operation.runId,
      correct: operation.kind === 'answer', sessionId: operation.trainerSession?.id || null,
    });
    return {};
  },
});

export const quizSync = createQuizSyncQueue({
  storage: AsyncStorage,
  onDiagnostic: diagnostic,
  getUid: () => auth.currentUser?.uid,
  shouldPresent: reward => Boolean(reward.starterBonusXP > 0 || reward.isNewBreed || reward.didCompleteBreed || reward.newlyUnlockedCoats?.length || reward.didLevelUp),
  send: async operation => {
    if (auth.currentUser?.uid !== operation.uid) throw Error('Sign in to sync your saved quiz.');
    if (operation.kind === 'attempt') {
      await quizStatsSync.enqueue(operation);
      return {};
    }
    if (operation.kind === 'answer') {
      const reward = await recordCorrectAnswer({ ...operation.answer, uid: operation.uid, answerId: operation.id, trainerSession: operation.trainerSession });
      // Persist the handoff before acknowledging this answer. A crash replays
      // the same server receipt; unavailable statistics never block XP/rewards.
      if (operation.trackStats) await quizStatsSync.enqueue(operation);
      // A server duplicate is a successful replay after an ambiguous response.
      // This outbox has not published its receipt yet, so present it once here.
      return { ...reward, duplicate: false };
    }
    if (operation.kind === 'finish') {
      const result = await awardDailyQuizCompletion(operation.uid, new Date(operation.createdAt), operation.trainerSession, operation.expectedCorrectCount, operation.id);
      return { ...result, eligible: operation.trainerSession ? result.eligible : false };
    }
    throw Error('Unknown saved quiz operation.');
  },
});

// Mounted at the application root, not the quiz: leaving a screen never tears
// down the outbox. Mobile foreground and web online events retry immediately;
// bounded backoff also recovers while a mobile connection changes mid-session.
export function startQuizSync() {
  const wake = uid => { quizSync.wake(uid); quizStatsSync.wake(uid); futureDiscoverySync.wake(uid); };
  const unsubscribe = onAuthStateChanged(auth, user => { if (user) wake(user.uid); });
  const foreground = AppState.addEventListener('change', state => { if (state === 'active') wake(); });
  const online = () => wake();
  // React Native also defines window, without the browser event APIs.
  const browserWindow = Platform.OS === 'web' && typeof window !== 'undefined'
    && typeof window.addEventListener === 'function'
    && typeof window.removeEventListener === 'function' ? window : null;
  browserWindow?.addEventListener('online', online);
  return () => {
    unsubscribe(); foreground.remove();
    browserWindow?.removeEventListener('online', online);
  };
}
