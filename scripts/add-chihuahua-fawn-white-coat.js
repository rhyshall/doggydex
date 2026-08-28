/* eslint-disable no-console */
// Add the Chihuahua Fawn & White coat document in Firestore.
// Usage: node scripts/add-chihuahua-fawn-white-coat.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('node:path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const docId = 'chihuahua__fawn_white';

async function addCoat() {
  const coatsRef = db.collection('coats');
  const docRef = coatsRef.doc(docId);

  await db.runTransaction(async (transaction) => {
    const [targetDoc, allCoatsSnapshot] = await Promise.all([
      transaction.get(docRef),
      transaction.get(coatsRef),
    ]);

    if (targetDoc.exists) {
      throw new Error(`${docId} already exists.`);
    }

    let maxCoatId = 0;
    allCoatsSnapshot.forEach((coatDoc) => {
      const coatId = coatDoc.data()?.coat_id;
      if (typeof coatId === 'number' && coatId > maxCoatId) {
        maxCoatId = coatId;
      }
    });

    transaction.set(docRef, {
      coat_id: maxCoatId + 1,
      coat_name: docId,
      breed_id: 'chihuahua',
      color_name: 'Fawn & White',
      image_exists: false,
      image_two_exists: false,
      image_three_exists: false,
      image_four_exists: false,
      image_five_exists: false,
      img_filename: 'chihuahua_fawn_white.jpg',
      img_two_filename: 'chihuahua_fawn_white_two.jpg',
      img_three_filename: 'chihuahua_fawn_white_three.jpg',
      img_four_filename: 'chihuahua_fawn_white_four.jpg',
      img_five_filename: 'chihuahua_fawn_white_five.jpg',
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  const createdDoc = await docRef.get();
  if (!createdDoc.exists) {
    throw new Error(`Verification failed: ${docId} was not created.`);
  }

  console.log('Added and verified new coat:', createdDoc.data());
}

addCoat().catch((error) => {
  console.error('Error adding Chihuahua Fawn & White coat:', error);
  process.exitCode = 1;
});
