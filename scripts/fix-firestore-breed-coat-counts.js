// Fix Firestore breed coat_count values and move orphaned Rough Collie coats to Collie.
// Usage: node scripts/fix-firestore-breed-coat-counts.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const collieMoves = ['blue_merle', 'sable_white', 'tricolor'].map((suffix) => ({
  sourceId: `rough_collie__${suffix}`,
  destinationId: `collie__${suffix}`,
}));

async function fixBreedCoatCounts() {
  const breedsRef = db.collection('breeds');
  const coatsRef = db.collection('coats');

  const result = await db.runTransaction(async (transaction) => {
    const [breedSnapshot, coatSnapshot] = await Promise.all([
      transaction.get(breedsRef),
      transaction.get(coatsRef),
    ]);

    const breedIds = new Set(breedSnapshot.docs.map((doc) => doc.id));
    const coatData = new Map(coatSnapshot.docs.map((doc) => [doc.id, doc.data()]));

    if (!breedIds.has('collie')) throw new Error("Breed document 'collie' does not exist.");

    collieMoves.forEach(({ sourceId, destinationId }) => {
      if (!coatData.has(sourceId)) throw new Error(`Source coat '${sourceId}' does not exist.`);
      if (coatData.has(destinationId)) throw new Error(`Destination coat '${destinationId}' already exists.`);

      const sourceData = coatData.get(sourceId);
      transaction.set(coatsRef.doc(destinationId), {
        ...sourceData,
        breed_id: 'collie',
        coat_name: destinationId,
        updated_at: FieldValue.serverTimestamp(),
      });
      transaction.delete(coatsRef.doc(sourceId));

      coatData.delete(sourceId);
      coatData.set(destinationId, { ...sourceData, breed_id: 'collie', coat_name: destinationId });
    });

    const actualCounts = new Map();
    coatData.forEach((data, coatId) => {
      const breedId = data?.breed_id;
      if (!breedIds.has(breedId)) throw new Error(`Coat '${coatId}' references missing breed '${breedId}'.`);
      actualCounts.set(breedId, (actualCounts.get(breedId) || 0) + 1);
    });

    const updates = [];
    breedSnapshot.docs.forEach((doc) => {
      const declared = doc.data()?.coat_count;
      const actual = actualCounts.get(doc.id) || 0;
      if (declared !== actual) {
        transaction.update(doc.ref, {
          coat_count: actual,
          updated_at: FieldValue.serverTimestamp(),
        });
        updates.push({ breed_id: doc.id, previous: declared, corrected: actual });
      }
    });

    return { moved_coats: collieMoves, count_updates: updates };
  });

  console.log(JSON.stringify(result, null, 2));
}

fixBreedCoatCounts().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
