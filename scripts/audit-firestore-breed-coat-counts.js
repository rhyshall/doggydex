// Audit Firestore breed coat_count values against actual coat documents.
// Usage: node scripts/audit-firestore-breed-coat-counts.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();

async function auditBreedCoatCounts() {
  const [breedSnapshot, coatSnapshot] = await Promise.all([
    db.collection('breeds').get(),
    db.collection('coats').get(),
  ]);

  const breedIds = new Set(breedSnapshot.docs.map((doc) => doc.id));
  const actualCounts = new Map();
  const orphanedCoats = [];
  const missingBreedIds = [];

  coatSnapshot.docs.forEach((doc) => {
    const breedId = doc.data()?.breed_id;
    if (typeof breedId !== 'string' || !breedId.trim()) {
      missingBreedIds.push(doc.id);
      return;
    }

    actualCounts.set(breedId, (actualCounts.get(breedId) || 0) + 1);
    if (!breedIds.has(breedId)) orphanedCoats.push({ coat_id: doc.id, breed_id: breedId });
  });

  const mismatches = breedSnapshot.docs
    .map((doc) => {
      const declared = doc.data()?.coat_count;
      const actual = actualCounts.get(doc.id) || 0;
      return {
        breed_id: doc.id,
        breed_name: doc.data()?.breed_name || doc.data()?.breed || doc.id,
        declared_coat_count: declared,
        actual_coat_count: actual,
      };
    })
    .filter(({ declared_coat_count: declared, actual_coat_count: actual }) => (
      !Number.isFinite(declared) || declared !== actual
    ))
    .sort((left, right) => left.breed_name.localeCompare(right.breed_name));

  const report = {
    total_breeds: breedSnapshot.size,
    total_coats: coatSnapshot.size,
    correct_breed_count: breedSnapshot.size - mismatches.length,
    mismatch_count: mismatches.length,
    mismatches,
    orphaned_coat_count: orphanedCoats.length,
    orphaned_coats: orphanedCoats,
    coats_missing_breed_id_count: missingBreedIds.length,
    coats_missing_breed_id: missingBreedIds,
  };

  console.log(JSON.stringify(report, null, 2));
  if (mismatches.length || orphanedCoats.length || missingBreedIds.length) process.exitCode = 2;
}

auditBreedCoatCounts().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
