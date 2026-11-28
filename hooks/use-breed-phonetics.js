import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase-services';
import { createPhoneticPreferenceStore, phoneticPreferenceKey } from '@/lib/phonetic-preference-store';

const stores = new Map();
function storeFor(uid, preference, defaultEnabled) {
  const key = preference ? `doggydex:${preference}:v1:${uid || 'guest'}` : phoneticPreferenceKey(uid);
  if (!stores.has(key)) stores.set(key, createPhoneticPreferenceStore(AsyncStorage, key, defaultEnabled));
  return stores.get(key);
}
export function useBreedPhonetics() {
  return usePlayerPreference(null, false);
}
export function useDoggyDexPhonetics() {
  return usePlayerPreference('show-doggydex-pronunciations', false);
}
export function useConfirmBeforeQuitting() {
  return usePlayerPreference('confirm-before-quitting', true);
}
function usePlayerPreference(preference, defaultEnabled) {
  const [uid, setUid] = useState(() => auth.currentUser?.uid || null);
  useEffect(() => onAuthStateChanged(auth, user => setUid(user?.uid || null)), []);
  const store = useMemo(() => storeFor(uid, preference, defaultEnabled), [uid, preference, defaultEnabled]);
  const enabled = useSyncExternalStore(store.subscribe, store.getSnapshot, () => defaultEnabled);
  useEffect(() => { store.initialize().catch(error => console.warn('Could not load player preference', error)); }, [store]);
  return [enabled, store.setEnabled];
}
