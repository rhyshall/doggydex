// Add the Rat Terrier breed document to Firestore.
// Usage: node scripts/add-rat-terrier.js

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

async function addRatTerrier() {
  const breedRef = db.collection('breeds').doc(breedId);

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(breedRef);
    if (snapshot.exists) throw new Error(`Breed document '${breedId}' already exists.`);

    transaction.set(breedRef, {
      breed_id: breedId,
      breed_name: 'Rat Terrier',
      breed: 'Rat Terrier',
      size_category: 'Small/Medium',
      weight_min_lbs: 10,
      weight_max_lbs: 25,
      height_min_inches: 10,
      height_max_inches: 18,
      energy_level: 'High',
      trainability: 5,
      fun_fact: 'Rat Terriers were prized on American farms for controlling vermin and are known for their speed, intelligence, and versatility.',
      historical_purpose: 'Farm work, vermin control, and hunting',
      origin_country: 'United States',
      popularity_rank: 84,
      coat_count: 0,
      category_tags: ['Terrier', 'Hunting'],
      thumbnail: 'rat_terrier_thumb.jpg',
      updated_at: FieldValue.serverTimestamp(),
    });
  });

  const snapshot = await breedRef.get();
  console.log(JSON.stringify({
    id: snapshot.id,
    exists: snapshot.exists,
    data: snapshot.data(),
  }, null, 2));
}

addRatTerrier().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
