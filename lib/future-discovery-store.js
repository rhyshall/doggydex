import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from './firebase-services';
import { advanceTrainerPath } from './trainer-path-store';
import { createQuizSyncQueue } from './quiz-sync-queue';
import { sendFuturePick } from './future-discovery-flow';

// Reuse the quiz's durable FIFO, account isolation, receipt replay and backoff.
// Separate storage keeps discovery actions out of quiz scoring/feedback.
export const futureDiscoverySync = createQuizSyncQueue({
  storage: AsyncStorage,
  storagePrefix: 'doggydex.future-discovery.v1',
  getUid: () => auth.currentUser?.uid,
  shouldPresent: () => false,
  compareOperations: (a, b) => a.actions[0].revision - b.actions[0].revision,
  send: operation => sendFuturePick(operation, advanceTrainerPath),
});
