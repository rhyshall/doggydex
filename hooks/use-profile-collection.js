import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase-services';
import catalog from '@/data/dog-breeds.json';

export function useProfileCollection(userId) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    let active = true;
    let stopCollection;
    let generation = 0;
    const stopAuth = onAuthStateChanged(auth, user => {
      stopCollection?.();
      const current = ++generation;
      setState({ userId, loading: true });
      if (!user || !userId || userId.includes('/')) {
        setState({ userId, unavailable: true });
        return;
      }
      stopCollection = onSnapshot(collection(db, 'users', userId, 'breedProgress'), snapshot => {
        if (!active || generation !== current) return;
        const records = Object.fromEntries(snapshot.docs.map(doc => [doc.id, doc.data()]));
        const total = catalog.breeds.length;
        const complete = catalog.breeds.filter(breed => records[breed.breed_id]?.completed === true).length;
        const discovered = catalog.breeds.filter(breed => records[breed.breed_id]?.discovered === true || records[breed.breed_id]?.completed === true).length;
        const coats = catalog.breeds.reduce((count, breed) => {
          const unlocked = new Set((records[breed.breed_id]?.unlockedCoats || []).map(String));
          return count + (breed.coats || []).filter(coat => unlocked.has(coat.coat_name) || unlocked.has(String(coat.coat_id))).length;
        }, 0);
        setState({ userId, records, complete, discovered, coats, total, percentage: total ? complete / total * 100 : 0 });
      }, error => {
        if (active && generation === current) setState({ userId, unavailable: error.code === 'permission-denied', error: true });
      });
    });
    return () => { active = false; generation++; stopAuth(); stopCollection?.(); };
  }, [userId]);
  return state.userId === userId ? state : { loading: true };
}
