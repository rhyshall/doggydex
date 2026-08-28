// Assign progress ranks to the newly added breed documents in Firestore.
// Usage: node scripts/assign-new-breed-progress-ranks.js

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
  rat_terrier: 30,
  neapolitan_mastiff: 23,
  great_swiss_mountain_dog: 30,
  german_pinscher: 17,
};

async function assignProgressRanks() {
  const breedsRef = db.collection('breeds');
  const refs = Object.keys(assignments).map((breedId) => breedsRef.doc(breedId));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(...refs);
    snapshots.forEach((snapshot) => {
      if (!snapshot.exists) throw new Error(`Breed document '${snapshot.id}' does not exist.`);
      transaction.update(snapshot.ref, {
        progress_rank: assignments[snapshot.id],
        updated_at: FieldValue.serverTimestamp(),
      });
    });
  });

  const snapshots = await db.getAll(...refs);
  const results = snapshots.map((snapshot) => ({
    breed_id: snapshot.id,
    progress_rank: snapshot.data()?.progress_rank,
  }));
  const invalid = results.filter(({ breed_id: breedId, progress_rank: rank }) => (
    rank !== assignments[breedId]
  ));

  console.log(JSON.stringify({ verified: invalid.length === 0, results }, null, 2));
  if (invalid.length) throw new Error(`Verification failed for ${invalid.length} breed documents.`);
}

assignProgressRanks().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
