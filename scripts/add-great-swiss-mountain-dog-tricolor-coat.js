// Add the Great Swiss Mountain Dog Tricolor (Black, Rust & White) coat to Firestore.
// Usage: node scripts/add-great-swiss-mountain-dog-tricolor-coat.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const breedId = 'great_swiss_mountain_dog';
const docId = `${breedId}__tricolor`;

async function addTricolorCoat() {
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const coatRef = coatsRef.doc(docId);

  await db.runTransaction(async (transaction) => {
    const [breedSnapshot, coatSnapshot, allCoatsSnapshot] = await Promise.all([
      transaction.get(breedRef),
      transaction.get(coatRef),
      transaction.get(coatsRef),
    ]);

    if (!breedSnapshot.exists) throw new Error(`Breed document '${breedId}' does not exist.`);
    if (coatSnapshot.exists) throw new Error(`Coat document '${docId}' already exists.`);

    let maxCoatId = 0;
    allCoatsSnapshot.forEach((document) => {
      const coatId = document.data()?.coat_id;
      if (typeof coatId === 'number' && coatId > maxCoatId) maxCoatId = coatId;
    });

    transaction.set(coatRef, {
      coat_id: maxCoatId + 1,
      coat_name: docId,
      breed_id: breedId,
      color_name: 'Tricolor (Black, Rust & White)',
      image_exists: false,
      image_two_exists: false,
      image_three_exists: false,
      img_filename: 'great_swiss_mountain_dog_tricolor.jpg',
      img_two_filename: 'great_swiss_mountain_dog_tricolor_two.jpg',
      img_three_filename: 'great_swiss_mountain_dog_tricolor_three.jpg',
      updated_at: FieldValue.serverTimestamp(),
    });

    transaction.update(breedRef, {
      coat_count: 1,
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  const [breedSnapshot, coatSnapshot] = await Promise.all([breedRef.get(), coatRef.get()]);
  console.log(JSON.stringify({
    breed: { id: breedSnapshot.id, coat_count: breedSnapshot.data()?.coat_count },
    coat: { id: coatSnapshot.id, exists: coatSnapshot.exists, data: coatSnapshot.data() },
  }, null, 2));
}

addTricolorCoat().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
