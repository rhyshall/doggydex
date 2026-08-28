import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import { signOut } from 'firebase/auth';

import { auth } from './firebase-services';
import { finishSignInTransition } from './auth-transition';

const ACCOUNT_STORAGE_KEYS = new Set([
  'dogCollection',
  'breedBadges',
]);

const AUTH_SETUP_KEY_PATTERNS = [
  /signup/i,
  /sign-up/i,
  /onboarding/i,
  /pending.*user/i,
  /pending.*account/i,
  /account.*setup/i,
  /username.*draft/i,
];

function isLogoutStorageKey(key) {
  const normalizedKey = String(key || '');
  return ACCOUNT_STORAGE_KEYS.has(normalizedKey)
    || AUTH_SETUP_KEY_PATTERNS.some((pattern) => pattern.test(normalizedKey));
}

export async function clearLocalAccountState() {
  const storedKeys = await AsyncStorage.getAllKeys();
  const keysToRemove = storedKeys.filter(isLogoutStorageKey);

  if (keysToRemove.length > 0) {
    await AsyncStorage.multiRemove(keysToRemove);
  }
}

export async function logoutUserSession() {
  finishSignInTransition();
  // Firebase owns its persisted auth record, so let signOut clear it before
  // removing any DoggyDex account/setup caches.
  await signOut(auth);

  const cleanupResults = await Promise.allSettled([
    clearLocalAccountState(),
    Promise.resolve().then(() => WebBrowser.dismissAuthSession()),
  ]);

  cleanupResults.forEach((result) => {
    if (result.status === 'rejected') {
      console.warn('Failed to clear part of the local logout session', result.reason);
    }
  });
}
