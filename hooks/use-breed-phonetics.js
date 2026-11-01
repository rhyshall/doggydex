import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase-services';
import { createPhoneticPreferenceStore, phoneticPreferenceKey } from '@/lib/phonetic-preference-store';

const stores = new Map();
function storeFor(uid) {
  const key = phoneticPreferenceKey(uid);
  if (!stores.has(key)) stores.set(key, createPhoneticPreferenceStore(AsyncStorage, key));
  return stores.get(key);
}
export function useBreedPhonetics() {
  const [uid, setUid] = useState(() => auth.currentUser?.uid || null);
  useEffect(() => onAuthStateChanged(auth, user => setUid(user?.uid || null)), []);
  const store = useMemo(() => storeFor(uid), [uid]);
  const enabled = useSyncExternalStore(store.subscribe, store.getSnapshot, () => false);
  useEffect(() => { store.initialize().catch(error => console.warn('Could not load pronunciation preference', error)); }, [store]);
  return [enabled, store.setEnabled];
}
