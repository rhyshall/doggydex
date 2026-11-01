import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase-services';
import { createQuizSyncQueue } from './quiz-sync-queue';
import { recordCorrectAnswer, awardDailyQuizCompletion } from './progression-store';

export const quizSync = createQuizSyncQueue({
  storage: AsyncStorage,
  getUid: () => auth.currentUser?.uid,
  shouldPresent: reward => Boolean(reward.starterBonusXP > 0 || reward.isNewBreed || reward.didCompleteBreed || reward.newlyUnlockedCoats?.length || reward.didLevelUp),
  send: async operation => {
    if (auth.currentUser?.uid !== operation.uid) throw Error('Sign in to sync your saved quiz.');
    if (operation.kind === 'answer') {
      const reward = await recordCorrectAnswer({ ...operation.answer, uid: operation.uid, answerId: operation.id, trainerSession: operation.trainerSession });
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
  const unsubscribe = onAuthStateChanged(auth, user => { if (user) quizSync.wake(user.uid); });
  const foreground = AppState.addEventListener('change', state => { if (state === 'active') quizSync.wake(); });
  const online = () => quizSync.wake();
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
