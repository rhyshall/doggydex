const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');

initializeApp({ credential: applicationDefault() });

const db = getFirestore();
const shouldWrite = process.argv.includes('--write');
const breedId = 'nova_scotia_duck_tolling_retriever';
const coats = [
  { suffix: 'red', colorName: 'Red' },
  { suffix: 'red_white', colorName: 'Red & White' },
];

async function addNovaScotiaDuckTollingRetriever() {
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const coatRefs = coats.map(({ suffix }) => coatsRef.doc(`${breedId}__${suffix}`));
  const [breedSnapshot, allCoatsSnapshot, ...coatSnapshots] = await Promise.all([
    breedRef.get(),
    coatsRef.get(),
    ...coatRefs.map((ref) => ref.get()),
  ]);

  if (breedSnapshot.exists) throw new Error(`Breed document '${breedId}' already exists.`);
  coatSnapshots.forEach((snapshot) => {
    if (snapshot.exists) throw new Error(`Coat document '${snapshot.id}' already exists.`);
  });

  let maxCoatId = 0;
  allCoatsSnapshot.forEach((document) => {
    const coatId = Number(document.data()?.coat_id);
    if (Number.isInteger(coatId) && coatId > maxCoatId) maxCoatId = coatId;
  });

  console.log('Breed document:', breedId);
  console.log('Progress rank: 23');
  coats.forEach(({ suffix }, index) => {
    console.log(`Coat document: ${breedId}__${suffix} (coat_id ${maxCoatId + index + 1})`);
  });

  if (!shouldWrite) {
    console.log('Dry run only. Re-run with --write to create the documents.');
    return;
  }

  const batch = db.batch();
  batch.create(breedRef, {
    breed_id: breedId,
    breed_name: 'Nova Scotia Duck Tolling Retriever',
    size_category: 'Medium',
    weight_min_lbs: 35,
    weight_max_lbs: 50,
    height_min_inches: 17,
    height_max_inches: 21,
    energy_level: 'High',
    trainability: 5,
    fun_fact: 'Tollers use their playful movement along the shoreline to attract curious waterfowl within range.',
    historical_purpose: 'Tolling and retrieving waterfowl',
    origin_country: 'Canada',
    popularity_rank: 69,
    progress_rank: 23,
    coat_count: coats.length,
    category_tags: ['Sporting', 'Retriever'],
    thumbnail: 'nova_scotia_duck_tolling_retriever_thumb.jpg',
    updated_at: FieldValue.serverTimestamp(),
  });

  coats.forEach(({ suffix, colorName }, index) => {
    const coatName = `${breedId}__${suffix}`;
    const filenameStem = `${breedId}_${suffix}`;
    batch.create(coatRefs[index], {
      coat_id: maxCoatId + index + 1,
      coat_name: coatName,
      breed_id: breedId,
      breed_name: 'Nova Scotia Duck Tolling Retriever',
      color_name: colorName,
      image_exists: true,
      image_two_exists: false,
      image_three_exists: false,
      img_filename: `${filenameStem}.jpg`,
      img_two_filename: `${filenameStem}_two.jpg`,
      img_three_filename: `${filenameStem}_three.jpg`,
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  await batch.commit();
  console.log('Created one breed and two coat documents.');
}

addNovaScotiaDuckTollingRetriever().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
