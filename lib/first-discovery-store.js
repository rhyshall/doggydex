import { collection, doc, getDocsFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase-services';
import { getLocalImgAsset } from './local-image-assets';
import { getLevelProgress, grantDiscoveryCoats } from './progression-store';
import { buildFirstDiscoveryCatalog, getStarterChoices, needsFirstDiscovery, sampleUnique, TRAINER_STYLES } from './first-discovery-rules';

export async function loadFirstDiscoveryCatalog() {
  const [breeds, coats] = await Promise.all([
    getDocsFromServer(collection(db, 'breeds')), getDocsFromServer(collection(db, 'coats')),
  ]);
  return buildFirstDiscoveryCatalog(
    breeds.docs.map(item => ({ id: item.id, data: item.data() })),
    coats.docs.map(item => ({ id: item.id, data: item.data() })), getLocalImgAsset,
  );
}

// Every choice and its collection grants commit together. A retried tap or a
// second device receives the already-saved stage instead of another reward.
export async function advanceFirstDiscovery(uid, catalog, action = { type: 'prepare' }) {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Please sign in again.');
  const userRef = doc(db, 'users', uid);
  return runTransaction(db, async transaction => {
    const userSnapshot = await transaction.get(userRef);
    const profile = userSnapshot.data() || {};
    if (!needsFirstDiscovery(profile)) return profile;
    const current = profile.firstDiscoverySetup;
    if (action.type === 'prepare' && current) return profile;
    // Read before writing, including on retries. No existing collections are overwritten.
    const tierOne = Object.values(catalog).filter(breed => breed.level === 1);
    const snapshots = await Promise.all(tierOne.map(breed => transaction.get(doc(db, 'users', uid, 'breedProgress', breed.id))));
    const progress = Object.fromEntries(tierOne.map((breed, i) => [breed.id, snapshots[i].data() || {}]));
    const discoveredIds = tierOne.filter(breed => progress[breed.id].discovered).map(breed => breed.id);
    let setup = current;
    let patch = {};
    if (!current) {
      if (action.type !== 'prepare') throw new Error('Reload your starter choices and try again.');
      setup = { version: 1, stage: 'choose', choices: getStarterChoices(catalog, discoveredIds), companionSelected: [] };
    } else if (action.type === 'select' && current.stage === 'choose') {
      if (!current.choices.some(choice => choice.breedId === action.breedId) || !catalog[action.breedId]) throw new Error('That starter is no longer available.');
      setup = { ...current, selectedBreedId: action.breedId };
    } else if (action.type === 'confirm' && current.stage === 'choose') {
      const choice = current.choices.find(item => item.breedId === action.breedId);
      const breed = catalog[choice?.breedId];
      if (!choice || !breed || discoveredIds.includes(breed.id)) throw new Error('That starter is no longer available.');
      const style = TRAINER_STYLES[choice.style];
      const startingCoat = breed.coats[0];
      setup = { ...current, stage: 'first-reveal' };
      patch = {
        firstDiscovery: { breedId: breed.id, breedName: breed.name, coatId: startingCoat.id, chosenAt: serverTimestamp() },
        trainerStyle: choice.style,
      };
      let grantIds = [startingCoat.id];
      if (choice.style === 'companion') {
        const friends = sampleUnique(tierOne.map(item => item.id).filter(id => id !== breed.id && !discoveredIds.includes(id)), style.bonusCount * 3);
        setup.companionOffers = Array.from({ length: style.bonusCount }, (_, round) => ({ breedIds: friends.slice(round * 3, round * 3 + 3) }));
      } else if (choice.style === 'clever') {
        setup.bonusCoatIds = sampleUnique(breed.coats.map(coat => coat.id).filter(id => id !== startingCoat.id && !progress[breed.id].unlockedCoats?.includes(id)), style.bonusCount);
        grantIds = [...grantIds, ...setup.bonusCoatIds];
      } else {
        patch.adventurerBreedIds = sampleUnique(Object.values(catalog).filter(item => item.level > getLevelProgress(profile.totalXP).level).map(item => item.id), style.bonusCount);
      }
      grantDiscoveryCoats(transaction, uid, breed, grantIds, progress[breed.id]);
    } else if (action.type === 'reveal-bonus' && current.stage === 'first-reveal') {
      setup = { ...current, stage: profile.trainerStyle === 'companion' ? 'companion-pick' : 'bonus' };
    } else if (action.type === 'pick-companion' && current.stage === 'companion-pick') {
      const round = current.companionSelected.length;
      if (action.round !== round) return profile;
      // The UI submits a card slot, never exposes its hidden breed as a label.
      if (!Number.isInteger(action.slot) || action.slot < 0 || action.slot >= 3) throw new Error('Choose one mystery card.');
      const id = current.companionOffers[round]?.breedIds[action.slot];
      const breed = catalog[id];
      if (!breed || id === profile.firstDiscovery?.breedId || current.companionSelected.includes(id)) throw new Error('That mystery discovery is unavailable.');
      grantDiscoveryCoats(transaction, uid, breed, [breed.coats[0].id], progress[id]);
      setup = { ...current, stage: 'companion-reveal', companionSelected: [...current.companionSelected, id], companionCoatIds: { ...current.companionCoatIds, [id]: breed.coats[0].id } };
    } else if (action.type === 'next-companion' && current.stage === 'companion-reveal') {
      if (action.round !== current.companionSelected.length) return profile;
      setup = { ...current, stage: current.companionSelected.length < current.companionOffers.length ? 'companion-pick' : 'bonus' };
    } else if (action.type === 'finish' && current.stage === 'bonus') {
      setup = { ...current, stage: 'complete', completedAt: serverTimestamp() };
    } else return profile;
    patch.firstDiscoverySetup = setup;
    transaction.set(userRef, patch, { merge: true });
    return { ...profile, ...patch };
  });
}
