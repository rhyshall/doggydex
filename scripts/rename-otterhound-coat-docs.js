// Rename and normalize three Otterhound coat documents atomically in Firestore.
// Usage: node scripts/rename-otterhound-coat-docs.js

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
const renames = [
  {
    oldId: 'otterhound__shaggy_black',
    newId: 'otterhound__black_tan',
    colorName: 'Black & Tan',
    filenameStem: 'otterhound_black_tan',
  },
  {
    oldId: 'otterhound__shaggy_brindle',
    newId: 'otterhound__grizzle_tan',
    colorName: 'Grizzle & Tan',
    filenameStem: 'otterhound_grizzle_tan',
  },
  {
    oldId: 'otterhound__shaggy_gray',
    newId: 'otterhound__blue_cream',
    colorName: 'Blue & Cream',
    filenameStem: 'otterhound_blue_cream',
  },
];

async function renameCoatDocuments() {
  const oldRefs = renames.map(({ oldId }) => coatsRef.doc(oldId));
  const newRefs = renames.map(({ newId }) => coatsRef.doc(newId));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(...oldRefs, ...newRefs);
    const oldSnapshots = snapshots.slice(0, oldRefs.length);
    const newSnapshots = snapshots.slice(oldRefs.length);

    oldSnapshots.forEach((snapshot, index) => {
      if (!snapshot.exists) {
        throw new Error(`Source document '${renames[index].oldId}' does not exist.`);
      }
    });
    newSnapshots.forEach((snapshot, index) => {
      if (snapshot.exists) {
        throw new Error(`Destination document '${renames[index].newId}' already exists.`);
      }
    });

    renames.forEach(({ newId, colorName, filenameStem }, index) => {
      transaction.set(newRefs[index], {
        ...oldSnapshots[index].data(),
        coat_name: newId,
        color_name: colorName,
        img_filename: `${filenameStem}.jpg`,
        img_two_filename: `${filenameStem}_two.jpg`,
        updated_at: FieldValue.serverTimestamp(),
      });
      transaction.delete(oldRefs[index]);
    });
  });

  const verificationSnapshots = await Promise.all([
    ...oldRefs.map((ref) => ref.get()),
    ...newRefs.map((ref) => ref.get()),
  ]);

  console.log('Source documents remaining:', verificationSnapshots
    .slice(0, oldRefs.length)
    .filter((snapshot) => snapshot.exists).length);
  verificationSnapshots.slice(oldRefs.length).forEach((snapshot) => {
    console.log(snapshot.id, snapshot.data());
  });
}

renameCoatDocuments().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
