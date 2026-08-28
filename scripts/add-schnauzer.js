// Add the combined Schnauzer breed and four coat documents to Firestore.
// Usage: node scripts/add-schnauzer.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const breedId = 'schnauzer';
const coats = [
  { suffix: 'salt_pepper', colorName: 'Salt & Pepper' },
  { suffix: 'black', colorName: 'Black' },
  { suffix: 'black_silver', colorName: 'Black & Silver' },
  { suffix: 'white', colorName: 'White' },
];

async function addSchnauzer() {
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
      breed_name: 'Schnauzer',
      size_category: 'Small/Large',
      weight_min_lbs: 11,
      weight_max_lbs: 85,
      height_min_inches: 12,
      height_max_inches: 28,
      energy_level: 'Medium/High',
      trainability: 4,
      fun_fact: 'The Schnauzer family includes Miniature, Standard, and Giant varieties, all known for their distinctive beards and eyebrows.',
      historical_purpose: 'Farm work, guarding, ratting, and companionship',
      origin_country: 'Germany',
      popularity_rank: null,
      coat_count: coats.length,
      category_tags: ['Working', 'Terrier'],
      thumbnail: 'schnauzer_thumb.jpg',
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

addSchnauzer().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
