// Rename the Mastiff breed document to English Mastiff in Firestore.
// The coat documents already use the english_mastiff prefix.
// Usage: node scripts/rename-mastiff-breed-to-english-mastiff.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const oldId = 'mastiff';
const newId = 'english_mastiff';

async function renameBreedDocument() {
  const oldRef = db.collection('breeds').doc(oldId);
  const newRef = db.collection('breeds').doc(newId);

  await db.runTransaction(async (transaction) => {
    const [oldSnapshot, newSnapshot] = await transaction.getAll(oldRef, newRef);

    if (!oldSnapshot.exists) throw new Error(`Source breed '${oldId}' does not exist.`);
    if (newSnapshot.exists) throw new Error(`Destination breed '${newId}' already exists.`);

    transaction.set(newRef, {
      ...oldSnapshot.data(),
      breed_id: newId,
      breed_name: 'English Mastiff',
      breed: 'English Mastiff',
      thumbnail: 'english_mastiff_thumb.jpg',
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.delete(oldRef);
  });

  const [oldSnapshot, newSnapshot] = await Promise.all([oldRef.get(), newRef.get()]);
  console.log('Source exists:', oldSnapshot.exists);
  console.log('Destination data:', newSnapshot.data());
}

renameBreedDocument().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
