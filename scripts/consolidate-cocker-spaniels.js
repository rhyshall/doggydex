/* eslint-disable no-console */
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');

const progressRanks = require('../data/breed-progress-ranks.json');

initializeApp({ credential: applicationDefault() });

const db = getFirestore();
const shouldWrite = process.argv.includes('--write');
const sourceBreedIds = ['cocker_spaniel', 'cocker_spaniel_american'];
const canonicalBreedId = 'american_cocker_spaniel';
const canonicalBreedName = 'American Cocker Spaniel';

function normalizeIds(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(String).filter(Boolean))];
}

function earliestTimestamp(values) {
  return values.filter(Boolean).sort((left, right) => left.toMillis() - right.toMillis())[0];
}

function latestTimestamp(values) {
  return values.filter(Boolean).sort((left, right) => right.toMillis() - left.toMillis())[0];
}

async function main() {
  const breedRefs = [...sourceBreedIds, canonicalBreedId].map((id) => db.collection('breeds').doc(id));
  const [breedDocs, canonicalCoats, users, ...sourceCoatSnapshots] = await Promise.all([
    db.getAll(...breedRefs),
    db.collection('coats').where('breed_id', '==', canonicalBreedId).get(),
    db.collection('users').get(),
    ...sourceBreedIds.map((id) => db.collection('coats').where('breed_id', '==', id).get()),
  ]);
  const breedById = new Map(breedDocs.map((breedDoc) => [breedDoc.id, breedDoc]));
  const progressRefs = users.docs.flatMap((userDoc) => (
    [...sourceBreedIds, canonicalBreedId].map((breedId) => (
      userDoc.ref.collection('breedProgress').doc(breedId)
    ))
  ));
  const progressDocs = progressRefs.length ? await db.getAll(...progressRefs) : [];
  const progressGroups = [];
  for (let index = 0; index < progressDocs.length; index += 3) {
    const group = progressDocs.slice(index, index + 3);
    if (group.some((progressDoc) => progressDoc.exists)) progressGroups.push(group);
  }
  const legacyBadgeSnapshots = await Promise.all(sourceBreedIds.map((breedId) => (
    db.collection('user_breed_badges').where('breed_id', '==', breedId).get()
  )));

  console.log('Breed documents:', Object.fromEntries(
    [...sourceBreedIds, canonicalBreedId].map((id) => [id, breedById.get(id)?.exists === true])
  ));
  console.log(`Canonical American coat documents: ${canonicalCoats.size}`);
  console.log(`Old-namespace coat documents: ${sourceCoatSnapshots.reduce((sum, snapshot) => sum + snapshot.size, 0)}`);
  console.log(`User progress groups to consolidate: ${progressGroups.length}`);
  console.log(`Legacy badges to rename: ${legacyBadgeSnapshots.reduce((sum, snapshot) => sum + snapshot.size, 0)}`);

  if (canonicalCoats.empty) throw new Error('Canonical American Cocker Spaniel coats are missing.');
  if (!breedById.get('cocker_spaniel')?.exists && !breedById.get(canonicalBreedId)?.exists) {
    throw new Error('No source breed data exists for American Cocker Spaniel.');
  }
  if (!shouldWrite) {
    console.log('Dry run only. Re-run with --write to consolidate the breed records.');
    return;
  }

  const canonicalBreedRef = db.collection('breeds').doc(canonicalBreedId);
  const sourceBreedData = breedById.get(canonicalBreedId)?.data()
    || breedById.get('cocker_spaniel')?.data()
    || breedById.get('cocker_spaniel_american')?.data();
  const canonicalCoatIds = new Set(canonicalCoats.docs.map((coatDoc) => coatDoc.id));
  const writer = db.bulkWriter();

  writer.set(canonicalBreedRef, {
    ...sourceBreedData,
    breed_id: canonicalBreedId,
    breed_name: canonicalBreedName,
    thumbnail: 'american_cocker_spaniel_thumb.jpg',
    coat_count: canonicalCoats.size,
    progress_rank: progressRanks[canonicalBreedId],
    updated_at: FieldValue.serverTimestamp(),
  }, { merge: true });

  sourceBreedIds.forEach((breedId) => {
    const sourceDoc = breedById.get(breedId);
    if (sourceDoc?.exists) writer.delete(sourceDoc.ref);
  });
  sourceCoatSnapshots.forEach((snapshot) => {
    snapshot.docs.forEach((coatDoc) => writer.delete(coatDoc.ref));
  });

  progressGroups.forEach((group) => {
    const existing = group.filter((progressDoc) => progressDoc.exists);
    const data = existing.map((progressDoc) => progressDoc.data() || {});
    const canonicalRef = group[2].ref;
    const unlockedCoats = normalizeIds(data.flatMap((record) => normalizeIds(record.unlockedCoats)))
      .map((coatId) => coatId
        .replace(/^cocker_spaniel__/, 'american_cocker_spaniel__')
        .replace(/^cocker_spaniel_american__/, 'american_cocker_spaniel__'))
      .filter((coatId) => canonicalCoatIds.has(coatId));
    const completed = [...canonicalCoatIds].every((coatId) => unlockedCoats.includes(coatId));
    const firstDiscoveredAt = earliestTimestamp(data.map((record) => record.firstDiscoveredAt));
    const lastCorrectAt = latestTimestamp(data.map((record) => record.lastCorrectAt));

    writer.set(canonicalRef, {
      breedId: canonicalBreedId,
      breedName: canonicalBreedName,
      discovered: data.some((record) => record.discovered === true),
      unlockedCoats,
      completed,
      timesCorrect: data.reduce((sum, record) => sum + Math.max(0, Number(record.timesCorrect) || 0), 0),
      ...(firstDiscoveredAt ? { firstDiscoveredAt } : {}),
      ...(lastCorrectAt ? { lastCorrectAt } : {}),
      progressionUpdatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    group.slice(0, 2).filter((progressDoc) => progressDoc.exists).forEach((progressDoc) => {
      writer.delete(progressDoc.ref);
    });
  });

  legacyBadgeSnapshots.forEach((snapshot) => {
    snapshot.docs.forEach((badgeDoc) => writer.set(badgeDoc.ref, {
      breed_id: canonicalBreedId,
      breed_name: canonicalBreedName,
      updated_at: FieldValue.serverTimestamp(),
    }, { merge: true }));
  });

  await writer.close();
  console.log('Consolidated American Cocker Spaniel and removed both redundant breed IDs.');
}

main().catch((error) => {
  console.error('Failed to consolidate Cocker Spaniels:', error);
  process.exitCode = 1;
});
