// Add the Bouvier des Flandres breed and five coat documents to Firestore.
// Usage: node scripts/add-bouvier-des-flandres.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const breedId = 'bouvier_des_flandres';
const coats = [
  { suffix: 'black', colorName: 'Black' },
  { suffix: 'gray', colorName: 'Gray' },
  { suffix: 'brindle', colorName: 'Brindle' },
  { suffix: 'fawn', colorName: 'Fawn' },
  { suffix: 'salt_pepper', colorName: 'Salt & Pepper' },
];

async function addBouvierDesFlandres() {
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const coatRefs = coats.map(({ suffix }) => coatsRef.doc(`${breedId}__${suffix}`));

  await db.runTransaction(async (transaction) => {
    const [breedSnapshot, allCoatsSnapshot, ...coatSnapshots] = await Promise.all([
      transaction.get(breedRef),
      transaction.get(coatsRef),
      ...coatRefs.map((ref) => transaction.get(ref)),
    ]);

    if (breedSnapshot.exists) throw new Error(`Breed document '${breedId}' already exists.`);
    coatSnapshots.forEach((snapshot) => {
      if (snapshot.exists) throw new Error(`Coat document '${snapshot.id}' already exists.`);
    });

    let maxCoatId = 0;
    allCoatsSnapshot.forEach((document) => {
      const coatId = document.data()?.coat_id;
      if (typeof coatId === 'number' && coatId > maxCoatId) maxCoatId = coatId;
    });

    transaction.set(breedRef, {
      breed_id: breedId,
      breed_name: 'Bouvier des Flandres',
      size_category: 'Large',
      weight_min_lbs: 70,
      weight_max_lbs: 110,
      height_min_inches: 24,
      height_max_inches: 28,
      energy_level: 'Medium/High',
      trainability: 4,
      fun_fact: 'The Bouvier des Flandres has a rugged double coat and a name meaning cattle herder of Flanders.',
      historical_purpose: 'Cattle herding, farm work, cart pulling, and guarding',
      origin_country: 'Belgium',
      popularity_rank: null,
      coat_count: coats.length,
      category_tags: ['Herding', 'Working'],
      thumbnail: 'bouvier_des_flandres_thumb.jpg',
      updated_at: FieldValue.serverTimestamp(),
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
        img_filename: `${filenameStem}.jpg`,
        img_two_filename: `${filenameStem}_two.jpg`,
        updated_at: FieldValue.serverTimestamp(),
      });
    });
  });

  const [breedSnapshot, ...coatSnapshots] = await Promise.all([
    breedRef.get(),
    ...coatRefs.map((ref) => ref.get()),
  ]);

  console.log('Breed:', breedSnapshot.data());
  coatSnapshots.forEach((snapshot) => console.log(snapshot.id, snapshot.data()));
}

addBouvierDesFlandres().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
