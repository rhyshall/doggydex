// Correct Firestore filenames that do not match their bundled quiz images.
// Usage: node scripts/correct-quiz-coat-image-mappings.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

const filenames = {
  'greyhound__black': 'greyhound_black.jpg',
  'greyhound__blue': 'greyhound_blue.jpg',
  'greyhound__blue_white': 'greyhound_blue_white.jpg',
  'greyhound__brindle': 'greyhound_brindle.jpg',
  'greyhound__fawn': 'greyhound_fawn.jpg',
  'greyhound__fawn_white': 'greyhound_fawn_white.jpg',
  'greyhound__red': 'greyhound_red.jpg',
  'greyhound__white': 'greyhound_white.jpg',
  'jack_russell_terrier__tricolor': 'jack_russel_terrier_tricolor.jpg',
  'jack_russell_terrier__white_black': 'jack_russel_terrier_white_black.jpg',
  'jack_russell_terrier__white_tan': 'jack_russel_terrier_white_tan.jpg',
  'japanese_chin__sesame_white': 'japanese_chin_sesame.jpg',
};

async function correctMappings() {
  const entries = Object.entries(filenames);
  const refs = entries.map(([docId]) => db.collection('coats').doc(docId));

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(...refs);
    snapshots.forEach((snapshot) => {
      if (!snapshot.exists) throw new Error(`Coat document '${snapshot.id}' does not exist.`);
    });

    entries.forEach(([docId, imgFilename], index) => {
      const extensionIndex = imgFilename.lastIndexOf('.');
      const imgTwoFilename = `${imgFilename.slice(0, extensionIndex)}_two${imgFilename.slice(extensionIndex)}`;
      transaction.update(refs[index], {
        img_filename: imgFilename,
        img_two_filename: imgTwoFilename,
        image_exists: true,
        image_two_exists: false,
        updated_at: FieldValue.serverTimestamp(),
      });
      console.log(`${docId} -> ${imgFilename}`);
    });
  });
}

correctMappings().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
