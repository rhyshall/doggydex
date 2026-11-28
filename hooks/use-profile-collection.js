import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase-services';
import catalog from '@/data/dog-breeds.json';
import { getCachedPublicTrainer, loadPublicTrainer } from '@/lib/public-trainer-store';

export function collectionSummary(records) {
  const total = catalog.breeds.length;
  const complete = catalog.breeds.filter(breed => records[breed.breed_id]?.completed === true).length;
  const discovered = catalog.breeds.filter(breed => records[breed.breed_id]?.discovered === true || records[breed.breed_id]?.completed === true || records[breed.breed_id]?.unlockedCoats?.length > 0).length;
  const coats = catalog.breeds.reduce((count, breed) => {
    const ids = records[breed.breed_id]?.unlockedCoats;
    const unlocked = new Set((Array.isArray(ids) ? ids : []).map(String));
    return count + (breed.coats || []).filter(coat => unlocked.has(coat.coat_name) || unlocked.has(String(coat.coat_id))).length;
  }, 0);
  const totalCoats = catalog.breeds.reduce((count, breed) => count + (breed.coats || []).length, 0);
  return { complete, discovered, coats, total, totalCoats, percentage: total ? complete / total * 100 : 0 };
}
function initialState(userId) {
  const cached = getCachedPublicTrainer(userId);
  return cached ? { userId, viewerUid: auth.currentUser?.uid, loading: false, ...cached, ...collectionSummary(cached.records) } : { userId, loading: true };
}
function errorMessage(error) {
  const code = error?.code?.replace('functions/', '');
  if (code === 'permission-denied') return 'This collection could not be accessed. Please try again.';
  if (code === 'deadline-exceeded' || code === 'unavailable' || code === 'network-request-failed') return 'Could not connect to the collection. Check your connection and try again.';
  if (code === 'invalid-argument') return 'This trainer link is invalid.';
  return 'Could not load this collection. Please try again.';
}
export function useProfileCollection(userId, { refresh = false } = {}) {
  const [state, setState] = useState(() => initialState(userId));
  useEffect(() => {
    let active = true, stopCollection, timer, generation = 0;
    let observedUid = Symbol('uninitialized');
    const fail = (error, current = generation) => {
      if (!active || current !== generation) return;
      clearTimeout(timer);
      if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn('[PUBLIC COLLECTION] Load failed', { userId, code: error?.code || 'unknown', message: error?.message });
      setState({ userId, viewerUid: auth.currentUser?.uid, loading: false, error: true,
        unavailable: error?.code === 'functions/not-found' && error.details?.reason === 'trainer-not-found', message: errorMessage(error) });
    };
    const startDeadline = () => {
      clearTimeout(timer);
      const current = generation;
      timer = setTimeout(() => { fail({ code: 'functions/deadline-exceeded', message: 'Collection initialization timed out.' }, current); generation++; stopCollection?.(); }, 16000);
    };
    if (typeof userId !== 'string' || !userId.trim() || userId.includes('/') || userId.length > 128) {
      fail({ code: 'functions/invalid-argument', message: 'Missing or invalid trainer ID.' });
      return () => { active = false; };
    }
    const load = user => {
      if (!active || observedUid === user?.uid) return;
      observedUid = user?.uid;
      stopCollection?.(); clearTimeout(timer);
      const current = ++generation;
      if (!user) { setState({ userId, loading: false, signInRequired: true }); return; }
      const cached = !refresh && userId !== user.uid ? getCachedPublicTrainer(userId) : null;
      if (cached) { setState({ userId, viewerUid: user.uid, loading: false, ...cached, ...collectionSummary(cached.records) }); return; }
      setState({ userId, viewerUid: user.uid, loading: true }); startDeadline();
      const receive = (records, profile) => {
        if (!active || generation !== current) return;
        try {
          const summary = collectionSummary(records);
          clearTimeout(timer);
          setState({ userId, viewerUid: user.uid, loading: false, records, profile, ...summary });
        } catch (error) { fail(error, current); }
      };
      try {
        if (userId === user.uid) {
          stopCollection = onSnapshot(collection(db, 'users', userId, 'breedProgress'), snapshot => {
            receive(Object.fromEntries(snapshot.docs.map(doc => [doc.id, doc.data()])));
          }, error => fail(error, current));
        } else {
          loadPublicTrainer(userId, { refresh }).then(({ records, profile }) => receive(records, profile)).catch(error => fail(error, current));
        }
      } catch (error) { fail(error, current); }
    };
    // Navigation from a profile already has an authenticated user. Do not wait
    // for another auth notification before using its fetched collection.
    startDeadline();
    if (auth.currentUser) load(auth.currentUser);
    const stopAuth = onAuthStateChanged(auth, load, error => fail(error));
    return () => { active = false; generation++; clearTimeout(timer); stopAuth(); stopCollection?.(); };
  }, [userId, refresh]);
  return state.userId === userId ? state : { userId, loading: true };
}
