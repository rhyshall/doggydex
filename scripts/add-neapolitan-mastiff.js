// Add the Neapolitan Mastiff breed and five coat documents to Firestore.
// Usage: node scripts/add-neapolitan-mastiff.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const breedId = 'neapolitan_mastiff';
const coats = [
  { suffix: 'blue', colorName: 'Blue' },
  { suffix: 'black', colorName: 'Black' },
  { suffix: 'mahogany', colorName: 'Mahogany' },
  { suffix: 'tawny', colorName: 'Tawny' },
  { suffix: 'brindle', colorName: 'Brindle' },
];

async function addNeapolitanMastiff() {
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
      breed_name: 'Neapolitan Mastiff',
      breed: 'Neapolitan Mastiff',
      size_category: 'Giant',
      weight_min_lbs: 110,
      weight_max_lbs: 150,
      height_min_inches: 24,
      height_max_inches: 31,
      energy_level: 'Medium/Low',
      trainability: 3,
      fun_fact: 'The Neapolitan Mastiff is an ancient Italian guardian known for its massive frame, loose skin, and deeply wrinkled face.',
      historical_purpose: 'Estate and property guarding',
      origin_country: 'Italy',
      popularity_rank: null,
      coat_count: coats.length,
      category_tags: ['Working', 'Guardian'],
      thumbnail: 'neapolitan_mastiff_thumb.jpg',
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
        image_three_exists: false,
        img_filename: `${filenameStem}.jpg`,
        img_two_filename: `${filenameStem}_two.jpg`,
        img_three_filename: `${filenameStem}_three.jpg`,
        updated_at: FieldValue.serverTimestamp(),
      });
    });
  });

  const [breedSnapshot, ...coatSnapshots] = await Promise.all([
    breedRef.get(),
    ...coatRefs.map((ref) => ref.get()),
  ]);

  console.log(JSON.stringify({
    breed: { id: breedSnapshot.id, exists: breedSnapshot.exists, data: breedSnapshot.data() },
    coats: coatSnapshots.map((snapshot) => ({
      id: snapshot.id,
      exists: snapshot.exists,
      data: snapshot.data(),
    })),
  }, null, 2));
}

addNeapolitanMastiff().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
