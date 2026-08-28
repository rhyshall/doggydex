// Add the Wirehaired Dachshund breed and five coat documents to Firestore.
// The document ID intentionally uses the requested "wirehaired_dachsund" spelling.
// Usage: node scripts/add-wirehaired-dachsund.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const breedId = 'wirehaired_dachsund';
const coats = [
  { suffix: 'wild_boar', colorName: 'Wild Boar' },
  { suffix: 'wheaten', colorName: 'Wheaten' },
  { suffix: 'red', colorName: 'Red' },
  { suffix: 'black_tan', colorName: 'Black & Tan' },
  { suffix: 'chocolate_tan', colorName: 'Chocolate & Tan' },
];

async function addBreedAndCoats() {
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const coatRefs = coats.map(({ suffix }) => coatsRef.doc(`${breedId}__${suffix}`));

  await db.runTransaction(async (transaction) => {
    const [breedSnapshot, allCoatsSnapshot, ...coatSnapshots] = await Promise.all([
      transaction.get(breedRef),
      transaction.get(coatsRef),
      ...coatRefs.map((ref) => transaction.get(ref)),
    ]);

    if (breedSnapshot.exists) {
      throw new Error(`Breed document '${breedId}' already exists.`);
    }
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
      breed_name: 'Wirehaired Dachshund',
      size_category: 'Small',
      weight_min_lbs: 11,
      weight_max_lbs: 32,
      height_min_inches: 8,
      height_max_inches: 9,
      energy_level: 'Medium',
      trainability: 3,
      fun_fact: 'The Wirehaired Dachshund has a coarse double coat and distinctive facial furnishings developed for hunting in rough cover.',
      historical_purpose: 'Hunting badgers and other burrowing game',
      origin_country: 'Germany',
      popularity_rank: null,
      coat_count: coats.length,
      category_tags: ['Hound'],
      thumbnail: `${breedId}_thumb.jpg`,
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

addBreedAndCoats().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
