// Assign deterministic trailing popularity ranks to breed documents with null/missing ranks.
// Usage: node scripts/backfill-null-popularity-ranks.js [--apply]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const apply = process.argv.includes('--apply');

async function backfillNullPopularityRanks() {
  const breedsRef = db.collection('breeds');
  const snapshot = await breedsRef.get();
  const documents = snapshot.docs.map((doc) => ({ ref: doc.ref, id: doc.id, ...doc.data() }));
  const ranked = documents.filter(({ popularity_rank: rank }) => Number.isFinite(rank));
  const unranked = documents
    .filter(({ popularity_rank: rank }) => rank == null || !Number.isFinite(rank))
    .sort((left, right) => {
      const leftName = left.breed_name || left.breed || left.id;
      const rightName = right.breed_name || right.breed || right.id;
      return leftName.localeCompare(rightName);
    });

  const maxExistingRank = ranked.reduce((max, breed) => Math.max(max, breed.popularity_rank), 0);
  const assignments = unranked.map((breed, index) => ({
    id: breed.id,
    breed_name: breed.breed_name || breed.breed || breed.id,
    popularity_rank: maxExistingRank + index + 1,
  }));

  if (apply && assignments.length) {
    const batch = db.batch();
    assignments.forEach(({ id, popularity_rank }) => {
      batch.update(breedsRef.doc(id), {
        popularity_rank,
        updated_at: FieldValue.serverTimestamp(),
      });
    });
    await batch.commit();
  }

  const verification = apply ? await breedsRef.get() : null;
  const remainingNull = verification
    ? verification.docs.filter((doc) => !Number.isFinite(doc.data().popularity_rank)).map((doc) => doc.id)
    : [];

  console.log(JSON.stringify({
    mode: apply ? 'apply' : 'dry-run',
    total_breeds: snapshot.size,
    max_existing_rank: maxExistingRank,
    assignments,
    remaining_null_after_apply: remainingNull,
  }, null, 2));

  if (remainingNull.length) {
    throw new Error(`Verification failed: ${remainingNull.length} breeds remain unranked.`);
  }
}

backfillNullPopularityRanks().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
