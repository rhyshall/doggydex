// Correct previously backfilled popularity ranks using the AKC 2025 rankings.
// Usage: node scripts/correct-backfilled-popularity-ranks.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const assignments = {
  bouvier_des_flandres: 100,
  groenendael: 120, // Ranked by AKC as Belgian Sheepdog.
  neapolitan_mastiff: 119,
  schnauzer: 93, // Ranked by AKC as Standard Schnauzer.
  // App-level estimate because AKC combines all Dachshund coat varieties at rank 5.
  wirehaired_dachshund: 85,
};

async function correctPopularityRanks() {
  const breedsRef = db.collection('breeds');
  const refs = Object.keys(assignments).map((breedId) => breedsRef.doc(breedId));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(...refs);
    snapshots.forEach((snapshot) => {
      if (!snapshot.exists) throw new Error(`Breed document '${snapshot.id}' does not exist.`);
      transaction.update(snapshot.ref, {
        popularity_rank: assignments[snapshot.id],
        updated_at: FieldValue.serverTimestamp(),
      });
    });
  });

  const verification = await db.getAll(...refs);
  const results = verification.map((snapshot) => ({
    id: snapshot.id,
    popularity_rank: snapshot.data()?.popularity_rank,
  }));

  const invalid = results.filter(({ id, popularity_rank }) => popularity_rank !== assignments[id]);
  console.log(JSON.stringify({ results, verified: invalid.length === 0 }, null, 2));
  if (invalid.length) throw new Error(`Verification failed for ${invalid.length} breed documents.`);
}

correctPopularityRanks().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
