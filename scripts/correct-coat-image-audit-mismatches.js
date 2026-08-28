// Correct image filename and existence-field mismatches found by the img audit.
// Usage: node scripts/correct-coat-image-audit-mismatches.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const corrections = {
  'australian_cattle_dog__red_speckled': {
    coat_name: 'australian_cattle_dog__red_speckled',
    img_filename: 'australian_cattle_dog_red_speckled.jpg',
    img_two_filename: 'australian_cattle_dog_red_speckled_two.jpg',
  },
  'lhasa_apso__white': {
    image_exists: false,
  },
  'belgian_tervuren__mahogany': {
    img_two_filename: 'belgian_tervuren_mahogany_two.jpg',
    image_two_exists: false,
  },
  'briard__gray': {
    image_exists: true,
  },
  'doberman_pinscher__black_rust': {
    image_two_exists: true,
  },
  'english_setter__blue_belton': {
    image_exists: true,
  },
};

async function correctMismatches() {
  const entries = Object.entries(corrections);
  const refs = entries.map(([documentId]) => db.collection('coats').doc(documentId));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(...refs);
    snapshots.forEach((snapshot) => {
      if (!snapshot.exists) throw new Error(`Coat document '${snapshot.id}' does not exist.`);
    });

    entries.forEach(([, fields], index) => {
      transaction.update(refs[index], {
        ...fields,
        updated_at: FieldValue.serverTimestamp(),
      });
    });
  });

  const snapshots = await Promise.all(refs.map((ref) => ref.get()));
  snapshots.forEach((snapshot) => console.log(snapshot.id, snapshot.data()));
}

correctMismatches().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
