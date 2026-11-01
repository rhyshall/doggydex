import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase-services';
import { initializeUserOnboarding } from '@/lib/user-store';

export function useUserOnboarding(user) {
  const uid = user?.uid;
  const [result, setResult] = useState(null);
  useEffect(() => {
    setResult(null);
    if (!uid) return undefined;
    let active = true;
    let initializing = false;
    let previousKey;
    const unsubscribe = onSnapshot(doc(db, 'users', uid), (snapshot) => {
      if (!active) return;
      const state = snapshot.data()?.onboarding ?? null;
      // XP/collection writes update this same document on every answer. Publish
      // only actual onboarding changes, not another full quiz render.
      const key = JSON.stringify(state);
      if (key !== previousKey) { previousKey = key; setResult({ uid, state }); }
      if (!state && !initializing) {
        initializing = true;
        initializeUserOnboarding({ uid }).catch(error => {
          initializing = false;
          console.warn('Could not load player onboarding', error);
        });
      }
    }, (error) => console.warn('Could not watch player onboarding', error));
    return () => { active = false; unsubscribe(); };
  }, [uid]);
  return uid && result && result.uid === uid ? result.state : null;
}
