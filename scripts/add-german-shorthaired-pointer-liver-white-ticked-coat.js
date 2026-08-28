// Add the German Shorthaired Pointer Liver & White Ticked coat to Firestore.
// Usage: node scripts/add-german-shorthaired-pointer-liver-white-ticked-coat.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const docId = 'german_shorthaired_pointer__liver_white_ticked';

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
      breed_id: 'german_shorthaired_pointer',
      color_name: 'Liver & White Ticked',
      image_exists: false,
      image_two_exists: false,
      image_three_exists: false,
      img_filename: 'german_shorthaired_pointer_liver_white_ticked.jpg',
      img_two_filename: 'german_shorthaired_pointer_liver_white_ticked_two.jpg',
      img_three_filename: 'german_shorthaired_pointer_liver_white_ticked_three.jpg',
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  const createdDoc = await docRef.get();
  console.log(JSON.stringify({
    document_exists: createdDoc.exists,
    document_id: createdDoc.id,
    document: createdDoc.data(),
  }, null, 2));
}

addCoat().catch((error) => {
  console.error('Error adding German Shorthaired Pointer Liver & White Ticked coat:', error);
  process.exit(1);
});
