// Rename the German Shorthaired Pointer Black & White coat to Black & White Ticked in Firestore.
// Usage: node scripts/rename-german-shorthaired-pointer-black-white-ticked.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const oldId = 'german_shorthaired_pointer__black_white';
const newId = 'german_shorthaired_pointer__black_white_ticked';

async function renameCoatDocument() {
  const oldRef = db.collection('coats').doc(oldId);
  const newRef = db.collection('coats').doc(newId);

  await db.runTransaction(async (transaction) => {
    const [oldSnapshot, newSnapshot] = await transaction.getAll(oldRef, newRef);

    if (!oldSnapshot.exists) throw new Error(`Source document '${oldId}' does not exist.`);
    if (newSnapshot.exists) throw new Error(`Destination document '${newId}' already exists.`);

    transaction.set(newRef, {
      ...oldSnapshot.data(),
      coat_name: newId,
      color_name: 'Black & White Ticked',
      img_filename: 'german_shorthaired_pointer_black_white_ticked.jpg',
      img_two_filename: 'german_shorthaired_pointer_black_white_ticked_two.jpg',
      img_three_filename: 'german_shorthaired_pointer_black_white_ticked_three.jpg',
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.delete(oldRef);
  });

  const [oldSnapshot, newSnapshot] = await Promise.all([oldRef.get(), newRef.get()]);
  console.log(JSON.stringify({
    source_exists: oldSnapshot.exists,
    destination_exists: newSnapshot.exists,
    destination_id: newSnapshot.id,
    destination: newSnapshot.data(),
  }, null, 2));
}

renameCoatDocument().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
