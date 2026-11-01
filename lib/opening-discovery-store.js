import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase-services';
import { grantDiscoveryCoats } from './progression-store';
import { transitionOpeningDiscovery } from './opening-discovery-state';
import baseTiers from '../data/opening-breed-tiers.json';

export async function advanceOpeningDiscovery(uid, rawCatalog, action = { type: 'prepare' }) {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Please sign in again.');
  const catalog = Object.fromEntries(Object.values(rawCatalog).map(breed => [breed.id, { ...breed, tier: baseTiers.breeds[breed.id] ?? null }]));
  return runTransaction(db, async transaction => {
    const userRef = doc(db, 'users', uid);
    // Confirmation knows the only breed it can grant before reading the profile.
    // Read both independently in the same transaction, not the entire catalog.
    const firstDogId = action.type === 'confirm' && catalog[action.breedId] ? action.breedId : null;
    const [userRecord, firstDogRecord] = await Promise.all([
      transaction.get(userRef),
      firstDogId ? transaction.get(doc(db, 'users', uid, 'breedProgress', firstDogId)) : Promise.resolve(null),
    ]);
    const profile = userRecord.data() || {};
    if (profile.firstDiscoverySetup?.stage === 'complete' || action.type === 'prepare' && profile.firstDiscoverySetup) return profile;
    const setup = profile.firstDiscoverySetup;
    if (setup && action.type !== 'prepare' && (action.stage !== setup.stage || action.round !== setup.round)) return profile;
    let ids = [];
    if (action.type === 'pick') {
      const id = Number.isInteger(action.slot) && setup?.offer?.breedIds[action.slot];
      if (id && catalog[id]) ids = [id];
    } else if (!['prepare', 'select', 'confirm', 'finish'].includes(action.type)) {
      // New offers and the final collection total still need authoritative
      // catalog-wide progress. Retain conflict detection for concurrent grants.
      ids = Object.keys(catalog);
    }
    const records = await Promise.all(ids.map(id => transaction.get(doc(db, 'users', uid, 'breedProgress', id))));
    const progress = Object.fromEntries(ids.map((id, index) => [id, records[index].data() || {}]));
    if (firstDogId) progress[firstDogId] = firstDogRecord.data() || {};
    const transition = transitionOpeningDiscovery(profile, catalog, progress, action);
    if (!transition) return profile;
    const { patch, grants } = transition;
    grants.forEach(({ breedId, coatId }) => grantDiscoveryCoats(transaction, uid, catalog[breedId], [coatId], progress[breedId]));
    if (patch.firstDiscovery) patch.firstDiscovery.chosenAt = serverTimestamp();
    if (patch.firstDiscoverySetup.stage === 'summary') patch.firstDiscoverySetup.openingCompletedAt = serverTimestamp();
    if (patch.firstDiscoverySetup.stage === 'complete') patch.firstDiscoverySetup.completedAt = serverTimestamp();
    transaction.set(userRef, patch, { merge: true });
    return { ...profile, ...patch };
  });
}
