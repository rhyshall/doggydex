import { httpsCallable } from 'firebase/functions';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, functions } from './firebase-services';

const cache = new Map();
const REQUEST_TIMEOUT_MS = 15000;
let sessionUid = auth.currentUser?.uid;
let sessionGeneration = 0;
onAuthStateChanged(auth, user => {
  if (sessionUid !== user?.uid) { sessionUid = user?.uid; sessionGeneration++; cache.clear(); }
});

export function getCachedPublicTrainer(uid) {
  const viewerUid = auth.currentUser?.uid;
  if (!viewerUid) return null;
  const entry = cache.get(`${viewerUid}:${uid}:true`);
  return entry?.data && Date.now() - entry.at < 30000 ? entry.data : null;
}

// Reuse an in-flight request and briefly cache profile -> collection navigation.
// Data never enters the owner's persistent collection cache.
export function loadPublicTrainer(uid, { includeCollection = true, refresh = false } = {}) {
  const viewerUid = auth.currentUser?.uid;
  if (!viewerUid) return Promise.reject(Object.assign(new Error('Sign in to view trainers.'), { code: 'functions/unauthenticated' }));
  if (typeof uid !== 'string' || !uid.trim() || uid.includes('/') || uid.length > 128) return Promise.reject(Object.assign(new Error('Invalid trainer ID.'), { code: 'functions/invalid-argument' }));
  const generation = sessionGeneration;
  const key = `${viewerUid}:${uid}:${includeCollection}`;
  const cached = cache.get(key);
  if (cached && (cached.pending ? Date.now() - cached.at < REQUEST_TIMEOUT_MS : !refresh && Date.now() - cached.at < 30000)) return cached.promise;
  if (cache.size >= 100) cache.clear();
  const entry = { pending: true, at: Date.now() };
  let timer;
  // The SDK starts its timeout AFTER awaiting auth headers. Bound that preflight
  // too, so a stalled token refresh cannot poison the shared pending cache.
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('Collection request timed out. Please try again.'), { code: 'functions/deadline-exceeded' })), REQUEST_TIMEOUT_MS);
  });
  const request = Promise.resolve().then(() => httpsCallable(functions, 'getPublicTrainer', { timeout: REQUEST_TIMEOUT_MS })({ uid, includeCollection }));
  entry.promise = Promise.race([request, deadline]).then(({ data }) => {
    if (auth.currentUser?.uid !== viewerUid || sessionGeneration !== generation) throw new Error('Account changed.');
    if (!data?.profile || typeof data.profile !== 'object' || (includeCollection && (!data.records || typeof data.records !== 'object' || Array.isArray(data.records)))) {
      throw Object.assign(new Error('The server returned an incomplete trainer collection.'), { code: 'functions/data-loss' });
    }
    entry.pending = false;
    entry.data = data;
    entry.at = Date.now();
    return data;
  }).catch(error => { if (cache.get(key) === entry) cache.delete(key); throw error; }).finally(() => clearTimeout(timer));
  cache.set(key, entry);
  return entry.promise;
}
