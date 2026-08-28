// Fix all issues reported by validate-firestore-catalog.js.
// Usage: node scripts/fix-firestore-catalog-validation-issues.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();

async function fixCatalogIssues() {
  const breeds = db.collection('breeds');
  const coats = db.collection('coats');
  const afghanBreedRef = breeds.doc('afghan_hound');
  const bluePicardyRef = breeds.doc('blue_picardy_spaniel');
  const afghanCoatRef = coats.doc('afghan_hound__black_tan');
  const bullOldRef = coats.doc('bull_terrier_tricolor');
  const bullNewRef = coats.doc('bull_terrier__tricolor');
  const cairnOldRef = coats.doc('cairn_terrier__brindle');
  const cairnNewRef = coats.doc('cairn_terrier__black_brindle');
  const chihuahuaRef = coats.doc('chihuahua__chocolate_white');
  const refs = [
    afghanBreedRef,
    bluePicardyRef,
    afghanCoatRef,
    bullOldRef,
    bullNewRef,
    cairnOldRef,
    cairnNewRef,
    chihuahuaRef,
  ];

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(...refs);
    const [
      afghanBreed,
      bluePicardy,
      afghanCoat,
      bullOld,
      bullNew,
      cairnOld,
      cairnNew,
      chihuahua,
    ] = snapshots;

    [afghanBreed, bluePicardy, afghanCoat, bullOld, cairnOld, chihuahua].forEach((snapshot) => {
      if (!snapshot.exists) throw new Error(`Required source document '${snapshot.id}' does not exist.`);
    });
    [bullNew, cairnNew].forEach((snapshot) => {
      if (snapshot.exists) throw new Error(`Destination document '${snapshot.id}' already exists.`);
    });

    transaction.update(afghanBreedRef, {
      thumbnail: 'afghan_hound_thumb.jpg',
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.update(bluePicardyRef, {
      size_category: 'Medium/Large',
      weight_min_lbs: 45,
      weight_max_lbs: 60,
      height_min_inches: 22,
      height_max_inches: 24,
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.update(afghanCoatRef, {
      color_name: 'Black & Tan',
      updated_at: FieldValue.serverTimestamp(),
    });

    transaction.set(bullNewRef, {
      ...bullOld.data(),
      coat_name: bullNewRef.id,
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.delete(bullOldRef);

    transaction.set(cairnNewRef, {
      ...cairnOld.data(),
      coat_name: cairnNewRef.id,
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.delete(cairnOldRef);

    transaction.update(chihuahuaRef, {
      coat_name: chihuahuaRef.id,
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  const verification = await db.getAll(
    afghanBreedRef,
    bluePicardyRef,
    afghanCoatRef,
    bullOldRef,
    bullNewRef,
    cairnOldRef,
    cairnNewRef,
    chihuahuaRef,
  );
  console.log(JSON.stringify(verification.map((snapshot) => ({
    id: snapshot.id,
    exists: snapshot.exists,
    data: snapshot.data(),
  })), null, 2));
}

fixCatalogIssues().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
