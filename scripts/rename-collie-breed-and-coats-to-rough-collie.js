// Rename the Collie breed and its coat documents to the Rough Collie namespace.
// Usage: node scripts/rename-collie-breed-and-coats-to-rough-collie.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const oldBreedId = 'collie';
const newBreedId = 'rough_collie';
const suffixes = ['blue_merle', 'sable_white', 'tricolor'];

async function renameCollieToRoughCollie() {
  const breedsRef = db.collection('breeds');
  const coatsRef = db.collection('coats');
  const oldBreedRef = breedsRef.doc(oldBreedId);
  const newBreedRef = breedsRef.doc(newBreedId);
  const oldCoatRefs = suffixes.map((suffix) => coatsRef.doc(`${oldBreedId}__${suffix}`));
  const newCoatRefs = suffixes.map((suffix) => coatsRef.doc(`${newBreedId}__${suffix}`));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(
      oldBreedRef,
      newBreedRef,
      ...oldCoatRefs,
      ...newCoatRefs,
    );

    const oldBreedSnapshot = snapshots[0];
    const newBreedSnapshot = snapshots[1];
    const oldCoatSnapshots = snapshots.slice(2, 2 + suffixes.length);
    const newCoatSnapshots = snapshots.slice(2 + suffixes.length);

    if (!oldBreedSnapshot.exists) throw new Error(`Source breed '${oldBreedId}' does not exist.`);
    if (newBreedSnapshot.exists) throw new Error(`Destination breed '${newBreedId}' already exists.`);
    oldCoatSnapshots.forEach((snapshot) => {
      if (!snapshot.exists) throw new Error(`Source coat '${snapshot.id}' does not exist.`);
    });
    newCoatSnapshots.forEach((snapshot) => {
      if (snapshot.exists) throw new Error(`Destination coat '${snapshot.id}' already exists.`);
    });

    transaction.set(newBreedRef, {
      ...oldBreedSnapshot.data(),
      breed_id: newBreedId,
      breed_name: 'Rough Collie',
      breed: 'Rough Collie',
      coat_count: suffixes.length,
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.delete(oldBreedRef);

    suffixes.forEach((suffix, index) => {
      const destinationId = `${newBreedId}__${suffix}`;
      transaction.set(newCoatRefs[index], {
        ...oldCoatSnapshots[index].data(),
        breed_id: newBreedId,
        coat_name: destinationId,
        updated_at: FieldValue.serverTimestamp(),
      });
      transaction.delete(oldCoatRefs[index]);
    });
  });

  const verification = await db.getAll(
    oldBreedRef,
    newBreedRef,
    ...oldCoatRefs,
    ...newCoatRefs,
  );
  const oldDocuments = [verification[0], ...verification.slice(2, 2 + suffixes.length)];
  const newDocuments = [verification[1], ...verification.slice(2 + suffixes.length)];
  const valid = oldDocuments.every((snapshot) => !snapshot.exists)
    && newDocuments.every((snapshot) => snapshot.exists);

  console.log(JSON.stringify({
    verified: valid,
    old_documents_exist: oldDocuments.filter((snapshot) => snapshot.exists).map((snapshot) => snapshot.id),
    new_documents: newDocuments.map((snapshot) => ({ id: snapshot.id, data: snapshot.data() })),
  }, null, 2));
  if (!valid) throw new Error('Rename verification failed.');
}

renameCollieToRoughCollie().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
