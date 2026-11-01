import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase-services';
import { ENDGAME_ORDER, collectionCompletion, pendingEndgameMilestones } from './endgame-rules';

const rows = snapshot => snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
const inFlight = new Map();

function assertOwner(uid) {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Account changed while checking collection milestones.');
}

// Server reads deliberately fail offline: a partial/stale cache must never award
// completion. Recheck on the next collection visit, app foreground or unlock.
export function reconcileEndgameMilestones(uid, { afterProgressChange = false } = {}) {
  assertOwner(uid);
  if (inFlight.has(uid)) {
    const pending = inFlight.get(uid);
    // A home-screen check may have started just before the final answer saved.
    // Wait for it, then read again rather than reuse its pre-unlock snapshot.
    return afterProgressChange
      ? pending.catch(() => {}).then(() => reconcileEndgameMilestones(uid))
      : pending;
  }
  const task = reconcile(uid).finally(() => inFlight.delete(uid));
  inFlight.set(uid, task);
  return task;
}

async function reconcile(uid) {
  const userRef = doc(db, 'users', uid);
  // Both reads are independent. Do not serialize the catalog behind the
  // profile while the quiz is waiting for a discovery/completion check.
  const [user, breedSnapshot] = await Promise.all([
    getDocFromServer(userRef),
    getDocsFromServer(collection(db, 'breeds')),
  ]);
  assertOwner(uid);
  if (!user.exists()) return [];
  const saved = user.data().collectionMilestones || {};
  if (ENDGAME_ORDER.every(kind => saved[kind]?.earnedAt)) return pendingEndgameMilestones(saved);
  const breeds = rows(breedSnapshot);
  const profile = user.data();
  if (profile.onboarding?.firstDiscoveryVersion === 3 && Array.isArray(profile.ownedBreedIds)) {
    const owned = new Set(profile.ownedBreedIds);
    // This is only a negative check using fresh server data. Actual awards
    // still validate every progress document inside the existing transaction.
    if (breeds.some(breed => !owned.has(breed.id))) return pendingEndgameMilestones(saved);
  }
  const progressSnapshot = await getDocsFromServer(collection(db, 'users', uid, 'breedProgress'));
  assertOwner(uid);
  const progress = rows(progressSnapshot);
  if (!collectionCompletion(breeds, [], progress).doggydexComplete) return pendingEndgameMilestones(saved);
  const coats = rows(await getDocsFromServer(collection(db, 'coats')));
  assertOwner(uid);
  const eligibility = collectionCompletion(breeds, coats, progress);
  if (!ENDGAME_ORDER.some(kind => eligibility[kind] && !saved[kind]?.earnedAt)) return pendingEndgameMilestones(saved);

  return runTransaction(db, async transaction => {
    assertOwner(uid);
    // Re-read progress inside the awarding transaction. Cross-device unlocks,
    // transaction retries and duplicate callers can only award each ID once.
    const [profile, ...records] = await Promise.all([
      transaction.get(userRef),
      ...breeds.map(breed => transaction.get(doc(db, 'users', uid, 'breedProgress', breed.id))),
    ]);
    assertOwner(uid);
    if (!profile.exists()) return [];
    const current = profile.data().collectionMilestones || {};
    const result = collectionCompletion(breeds, coats, records.map((record, index) => ({ ...record.data(), id: breeds[index].id })));
    const additions = {};
    for (const kind of ENDGAME_ORDER) {
      if (!result[kind] || current[kind]?.earnedAt) continue;
      additions[kind] = {
        earnedAt: serverTimestamp(),
        totalBreeds: result.total,
        // Snapshot the collection size and a few silhouettes for this moment.
        breedNames: breeds.filter((_, index) => index % Math.max(1, Math.floor(breeds.length / 8)) === 0).slice(0, 8).map(breed => breed.breed_name || breed.id),
      };
    }
    if (Object.keys(additions).length) transaction.set(userRef, { collectionMilestones: additions }, { merge: true });
    return pendingEndgameMilestones({ ...current, ...additions });
  });
}

// Claim immediately before playback, not when dismissed. This is an at-most-once
// automatic presentation across devices/reinstalls, including interrupted shows.
export async function claimNextEndgameCelebration(uid) {
  assertOwner(uid);
  return runTransaction(db, async transaction => {
    const ref = doc(db, 'users', uid);
    const snapshot = await transaction.get(ref);
    assertOwner(uid);
    const milestones = snapshot.data()?.collectionMilestones || {};
    const kind = pendingEndgameMilestones(milestones)[0];
    if (!kind) return null;
    transaction.update(ref, { [`collectionMilestones.${kind}.celebrationStartedAt`]: serverTimestamp() });
    return { kind, ...milestones[kind] };
  });
}
