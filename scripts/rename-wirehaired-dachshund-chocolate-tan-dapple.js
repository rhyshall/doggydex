// Rename the Wirehaired Dachshund Chocolate & Tan coat to Chocolate & Tan Dapple.
// Usage: node scripts/rename-wirehaired-dachshund-chocolate-tan-dapple.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const oldId = 'wirehaired_dachshund__chocolate_tan';
const newId = 'wirehaired_dachshund__chocolate_tan_dapple';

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
      color_name: 'Chocolate & Tan Dapple',
      img_filename: 'wirehaired_dachshund_chocolate_tan_dapple.jpg',
      img_two_filename: 'wirehaired_dachshund_chocolate_tan_dapple_two.jpg',
      updated_at: FieldValue.serverTimestamp(),
    });
    transaction.delete(oldRef);
  });

  const [oldSnapshot, newSnapshot] = await Promise.all([oldRef.get(), newRef.get()]);
  console.log('Source exists:', oldSnapshot.exists);
  console.log('Destination data:', newSnapshot.data());
}

renameCoatDocument().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
