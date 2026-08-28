// Add the Great Swiss Mountain Dog breed document to Firestore.
// Usage: node scripts/add-great-swiss-mountain-dog.js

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

async function addGreatSwissMountainDog() {
  const breedRef = db.collection('breeds').doc(breedId);

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(breedRef);
    if (snapshot.exists) throw new Error(`Breed document '${breedId}' already exists.`);

    transaction.set(breedRef, {
      breed_id: breedId,
      breed_name: 'Great Swiss Mountain Dog',
      breed: 'Great Swiss Mountain Dog',
      size_category: 'Large',
      weight_min_lbs: 85,
      weight_max_lbs: 140,
      height_min_inches: 23.5,
      height_max_inches: 28.5,
      energy_level: 'Medium',
      trainability: 4,
      fun_fact: 'The Great Swiss Mountain Dog is the largest of Switzerland’s four native Sennenhund breeds.',
      historical_purpose: 'Draft work, livestock driving, and farm guarding',
      origin_country: 'Switzerland',
      popularity_rank: 71,
      coat_count: 0,
      category_tags: ['Working', 'Guardian'],
      thumbnail: 'great_swiss_mountain_dog_thumb.jpg',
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

addGreatSwissMountainDog().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
