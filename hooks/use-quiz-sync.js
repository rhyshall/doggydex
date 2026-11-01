import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { quizSync } from '@/lib/quiz-sync-store';

export function useQuizSync(uid) {
  const getSnapshot = useCallback(() => quizSync.snapshot(uid), [uid]);
  const state = useSyncExternalStore(quizSync.subscribe, getSnapshot, getSnapshot);
  useEffect(() => { if (uid) quizSync.wake(uid); }, [uid]);
  return state;
}
