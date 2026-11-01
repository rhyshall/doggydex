import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { auth, db } from './firebase-services';
import { getLoadedTrainerProfile } from '../hooks/use-trainer-profile';

export async function loadQuizPlayerData(uid, modern) {
  if (!uid) return { profile: {}, records: [] };
  const assertCurrent = () => {
    if (auth.currentUser?.uid !== uid) throw new Error('Account changed while preparing the quiz.');
  };
  assertCurrent();
  const cached = getLoadedTrainerProfile(uid);
  const profilePromise = cached ? Promise.resolve(cached) : getDoc(doc(db, 'users', uid)).then(snapshot => snapshot.data() || {});
  // Legacy accounts still need their collection records. V3 transactions keep
  // ownedBreedIds on the live profile, including starter/wildcard/legendary grants.
  const readRecords = () => getDocs(collection(db, 'users', uid, 'breedProgress'))
    .then(snapshot => snapshot.docs.map(item => ({ ...item.data(), id: item.id })));
  const legacyRecords = !modern ? readRecords() : null;
  const [profile, records] = await Promise.all([profilePromise, legacyRecords]);
  assertCurrent();
  const canUseOwnership = modern && profile.onboarding?.firstDiscoveryVersion === 3 && Array.isArray(profile.ownedBreedIds);
  const result = { profile, records: records || (canUseOwnership ? [] : await readRecords()) };
  assertCurrent();
  return result;
}
