// Add the Bluetick Coonhound breed and its two coat documents to Firestore.
// Usage: node scripts/add-bluetick-coonhound.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const breedId = 'bluetick_coonhound';
const coats = [
  { suffix: 'blue_ticked_black', colorName: 'Blue Ticked & Black' },
  { suffix: 'blue_ticked_black_tan', colorName: 'Blue Ticked, Black & Tan' },
];

async function addBluetickCoonhound() {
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
      if (Number.isInteger(coatId) && coatId > maxCoatId) maxCoatId = coatId;
    });

    transaction.set(breedRef, {
      breed_id: breedId,
      breed_name: 'Bluetick Coonhound',
      size_category: 'Medium/Large',
      weight_min_lbs: 45,
      weight_max_lbs: 80,
      height_min_inches: 21,
      height_max_inches: 27,
      energy_level: 'High',
      trainability: 4,
      fun_fact: 'Bluetick Coonhounds are named for the dark ticking that gives their coats a mottled blue appearance.',
      historical_purpose: 'Tracking and treeing raccoons and other game',
      origin_country: 'United States',
      popularity_rank: 137,
      progress_rank: 30,
      coat_count: coats.length,
      category_tags: ['Hound', 'Hunting'],
      thumbnail: 'bluetick_coonhound_thumb.jpg',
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

  console.log('Breed:', breedSnapshot.id, breedSnapshot.data());
  coatSnapshots.forEach((snapshot) => console.log('Coat:', snapshot.id, snapshot.data()));
}

addBluetickCoonhound().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
