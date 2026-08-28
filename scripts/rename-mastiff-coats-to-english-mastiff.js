// Rename all Mastiff coat documents to the English Mastiff namespace.
// Usage: node scripts/rename-mastiff-coats-to-english-mastiff.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const coatsRef = db.collection('coats');
const suffixes = ['apricot', 'brindle', 'fawn'];

async function renameCoatDocuments() {
  const oldRefs = suffixes.map((suffix) => coatsRef.doc(`mastiff__${suffix}`));
  const newRefs = suffixes.map((suffix) => coatsRef.doc(`english_mastiff__${suffix}`));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(...oldRefs, ...newRefs);
    const oldSnapshots = snapshots.slice(0, suffixes.length);
    const newSnapshots = snapshots.slice(suffixes.length);

    oldSnapshots.forEach((snapshot, index) => {
      if (!snapshot.exists) throw new Error(`Source document '${oldRefs[index].id}' does not exist.`);
    });
    newSnapshots.forEach((snapshot, index) => {
      if (snapshot.exists) throw new Error(`Destination document '${newRefs[index].id}' already exists.`);
    });

    suffixes.forEach((suffix, index) => {
      const newId = `english_mastiff__${suffix}`;
      transaction.set(newRefs[index], {
        ...oldSnapshots[index].data(),
        breed_id: 'english_mastiff',
        coat_name: newId,
        img_filename: `english_mastiff_${suffix}.jpg`,
        img_two_filename: `english_mastiff_${suffix}_two.jpg`,
        updated_at: FieldValue.serverTimestamp(),
      });
      transaction.delete(oldRefs[index]);
    });
  });

  const snapshots = await Promise.all([
    ...oldRefs.map((ref) => ref.get()),
    ...newRefs.map((ref) => ref.get()),
  ]);
  console.log('Source documents remaining:', snapshots.slice(0, suffixes.length)
    .filter((snapshot) => snapshot.exists).length);
  snapshots.slice(suffixes.length).forEach((snapshot) => console.log(snapshot.id, snapshot.data()));
}

renameCoatDocuments().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
