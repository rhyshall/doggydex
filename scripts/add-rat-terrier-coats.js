// Add five Rat Terrier coat documents to Firestore.
// Usage: node scripts/add-rat-terrier-coats.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const breedId = 'rat_terrier';
const coats = [
  { suffix: 'tricolor', colorName: 'Tricolor' },
  { suffix: 'black_white', colorName: 'Black & White' },
  { suffix: 'chocolate_white', colorName: 'Chocolate & White' },
  { suffix: 'blue_white', colorName: 'Blue & White' },
  { suffix: 'tan_white', colorName: 'Tan & White' },
];

async function addRatTerrierCoats() {
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const coatRefs = coats.map(({ suffix }) => coatsRef.doc(`${breedId}__${suffix}`));

  await db.runTransaction(async (transaction) => {
    const [breedSnapshot, allCoatsSnapshot, ...coatSnapshots] = await Promise.all([
      transaction.get(breedRef),
      transaction.get(coatsRef),
      ...coatRefs.map((ref) => transaction.get(ref)),
    ]);

    if (!breedSnapshot.exists) throw new Error(`Breed document '${breedId}' does not exist.`);
    coatSnapshots.forEach((snapshot) => {
      if (snapshot.exists) throw new Error(`Coat document '${snapshot.id}' already exists.`);
    });

    let maxCoatId = 0;
    allCoatsSnapshot.forEach((document) => {
      const coatId = document.data()?.coat_id;
      if (typeof coatId === 'number' && coatId > maxCoatId) maxCoatId = coatId;
    });

    coats.forEach(({ suffix, colorName }, index) => {
      const coatName = `${breedId}__${suffix}`;
      const filenameStem = `${breedId}_${suffix}`;
      transaction.set(coatRefs[index], {
        coat_id: maxCoatId + index + 1,
        coat_name: coatName,
        breed_id: breedId,
        color_name: colorName,
        image_exists: false,
        image_two_exists: false,
        image_three_exists: false,
        img_filename: `${filenameStem}.jpg`,
        img_two_filename: `${filenameStem}_two.jpg`,
        img_three_filename: `${filenameStem}_three.jpg`,
        updated_at: FieldValue.serverTimestamp(),
      });
    });

    transaction.update(breedRef, {
      coat_count: coats.length,
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  const [breedSnapshot, ...coatSnapshots] = await Promise.all([
    breedRef.get(),
    ...coatRefs.map((ref) => ref.get()),
  ]);

  console.log(JSON.stringify({
    breed: { id: breedSnapshot.id, coat_count: breedSnapshot.data()?.coat_count },
    coats: coatSnapshots.map((snapshot) => ({
      id: snapshot.id,
      exists: snapshot.exists,
      data: snapshot.data(),
    })),
  }, null, 2));
}

addRatTerrierCoats().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
