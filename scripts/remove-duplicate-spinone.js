/* eslint-disable no-console */
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');

initializeApp({ credential: applicationDefault() });

const db = getFirestore();
const shouldWrite = process.argv.includes('--write');
const duplicateBreedId = 'spinone';
const canonicalBreedId = 'spinone_italiano';
const canonicalBreedName = 'Spinone Italiano';

function normalizeIds(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(String).filter(Boolean))];
}

function earliestTimestamp(left, right) {
  if (!left) return right;
  if (!right) return left;
  return left.toMillis() <= right.toMillis() ? left : right;
}

function latestTimestamp(left, right) {
  if (!left) return right;
  if (!right) return left;
  return left.toMillis() >= right.toMillis() ? left : right;
}

async function main() {
  const duplicateBreedRef = db.collection('breeds').doc(duplicateBreedId);
  const canonicalBreedRef = db.collection('breeds').doc(canonicalBreedId);
  const [duplicateBreed, canonicalBreed, duplicateCoats, canonicalCoats, users, legacyBadges] = await Promise.all([
    duplicateBreedRef.get(),
    canonicalBreedRef.get(),
    db.collection('coats').where('breed_id', '==', duplicateBreedId).get(),
    db.collection('coats').where('breed_id', '==', canonicalBreedId).get(),
    db.collection('users').get(),
    db.collection('user_breed_badges').where('breed_id', '==', duplicateBreedId).get(),
  ]);
  const legacyProgressRefs = users.docs.map((userDoc) => (
    userDoc.ref.collection('breedProgress').doc(duplicateBreedId)
  ));
  const legacyProgress = legacyProgressRefs.length
    ? (await db.getAll(...legacyProgressRefs)).filter((progressDoc) => progressDoc.exists)
    : [];

  if (!canonicalBreed.exists) {
    throw new Error(`Canonical breed ${canonicalBreedId} does not exist.`);
  }

  console.log(`Duplicate breed document exists: ${duplicateBreed.exists}`);
  console.log(`Duplicate coat documents: ${duplicateCoats.size}`);
  console.log(`User breedProgress records to merge: ${legacyProgress.length}`);
  console.log(`Legacy badge records to rename: ${legacyBadges.size}`);

  if (!shouldWrite) {
    console.log('Dry run only. Re-run with --write to migrate references and delete the duplicate.');
    return;
  }

  const canonicalCoatIds = new Set(canonicalCoats.docs.map((coatDoc) => coatDoc.id));
  const canonicalProgressRefs = legacyProgress.map((progressDoc) => (
    progressDoc.ref.parent.parent.collection('breedProgress').doc(canonicalBreedId)
  ));
  const canonicalProgressDocs = canonicalProgressRefs.length
    ? await db.getAll(...canonicalProgressRefs)
    : [];
  const batch = db.batch();

  legacyProgress.forEach((legacyDoc, index) => {
    const legacy = legacyDoc.data() || {};
    const canonical = canonicalProgressDocs[index]?.data() || {};
    const mappedLegacyCoats = normalizeIds(legacy.unlockedCoats)
      .map((coatId) => coatId.replace(/^spinone__/, 'spinone_italiano__'))
      .filter((coatId) => canonicalCoatIds.has(coatId));
    const unlockedCoats = normalizeIds([
      ...normalizeIds(canonical.unlockedCoats),
      ...mappedLegacyCoats,
    ]);
    const completed = canonicalCoatIds.size > 0
      && [...canonicalCoatIds].every((coatId) => unlockedCoats.includes(coatId));

    batch.set(canonicalProgressRefs[index], {
      breedId: canonicalBreedId,
      breedName: canonicalBreedName,
      discovered: canonical.discovered === true || legacy.discovered === true,
      unlockedCoats,
      completed,
      timesCorrect: Math.max(0, Number(canonical.timesCorrect) || 0)
        + Math.max(0, Number(legacy.timesCorrect) || 0),
      firstDiscoveredAt: earliestTimestamp(canonical.firstDiscoveredAt, legacy.firstDiscoveredAt),
      lastCorrectAt: latestTimestamp(canonical.lastCorrectAt, legacy.lastCorrectAt),
      progressionUpdatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    batch.delete(legacyDoc.ref);
  });

  legacyBadges.docs.forEach((badgeDoc) => {
    batch.set(badgeDoc.ref, {
      breed_id: canonicalBreedId,
      breed_name: canonicalBreedName,
      updated_at: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  duplicateCoats.docs.forEach((coatDoc) => batch.delete(coatDoc.ref));
  if (duplicateBreed.exists) batch.delete(duplicateBreedRef);

  await batch.commit();
  console.log(`Removed duplicate ${duplicateBreedId} and migrated all discovered references to ${canonicalBreedId}.`);
}

main().catch((error) => {
  console.error('Failed to remove duplicate Spinone:', error);
  process.exitCode = 1;
});
