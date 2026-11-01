import { useSyncExternalStore } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase-services';
import { initializeUserOnboarding } from '@/lib/user-store';

const EMPTY = { user: null, profile: null, loading: true, error: null };
let snapshot = EMPTY;
const listeners = new Set();
let stopAuth, stopProfile, generation = 0;
function publish(value) {
  snapshot = value;
  listeners.forEach(listener => listener());
}
function stop() {
  generation++;
  stopProfile?.(); stopAuth?.();
  stopProfile = stopAuth = undefined;
}
function start() {
  stopAuth = onAuthStateChanged(auth, user => {
    stopProfile?.(); stopProfile = undefined;
    const current = ++generation;
    publish({ user, profile: null, loading: Boolean(user), error: null });
    if (!user) return;
    let initializing = false, profileReady = false;
    const valid = () => generation === current && auth.currentUser?.uid === user.uid;
    stopProfile = onSnapshot(doc(db, 'users', user.uid), result => {
      if (!valid()) return;
      const profile = result.data();
      if (profile?.onboarding) {
        profileReady = true;
        publish({ user, profile, loading: false, error: null });
      } else if (!initializing) {
        // Established profiles need no separate server read or migration probe.
        initializing = true;
        initializeUserOnboarding(user).catch(error => {
          if (valid() && !profileReady) publish({ user, profile: null, loading: false, error });
        });
      }
    }, error => {
      if (valid()) publish({ user, profile: null, loading: false, error });
    });
  });
}
function subscribe(listener) {
  listeners.add(listener);
  if (listeners.size === 1) start();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { stop(); snapshot = EMPTY; }
  };
}
function retry() {
  stop(); publish(EMPTY);
  if (listeners.size) start();
}
const getSnapshot = () => snapshot;
const getServerSnapshot = () => EMPTY;

// Startup consumers may reuse the live profile already required by the route.
// Never return another account's data or retain it beyond store teardown.
export function getLoadedTrainerProfile(uid) {
  if (!uid || auth.currentUser?.uid !== uid || snapshot.user?.uid !== uid || snapshot.loading || snapshot.error) return null;
  return snapshot.profile;
}

// All mounted routes/providers share one live profile subscription. Nothing is
// retained after the last subscriber leaves or an Authentication change arrives.
export function useTrainerProfile() {
  const result = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { ...result, retry };
}
