/* eslint-disable no-console */
// Add third-image metadata to every Firestore coat document.
// Usage: node scripts/add-coat-image-three-fields.js [--dry-run]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('node:path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const dryRun = process.argv.includes('--dry-run');
const maxBatchSize = 450;

function getThirdImageFilename(data, documentId) {
  const firstFilename = typeof data.img_filename === 'string'
    ? data.img_filename.trim()
    : '';

  if (!firstFilename) {
    throw new Error(`Coat ${documentId} is missing img_filename.`);
  }

  const extensionIndex = firstFilename.lastIndexOf('.');
  const stem = extensionIndex > 0
    ? firstFilename.slice(0, extensionIndex)
    : firstFilename;
  const extension = extensionIndex > 0
    ? firstFilename.slice(extensionIndex)
    : '.jpg';

  return `${stem}_three${extension}`;
}

async function main() {
  const snapshot = await db.collection('coats').get();
  const updates = snapshot.docs.map((document) => ({
    ref: document.ref,
    imgThreeFilename: getThirdImageFilename(document.data(), document.id),
  }));

  console.log(`Coat documents scanned: ${snapshot.size}`);
  console.log(`Coat documents to update: ${updates.length}`);

  if (dryRun) {
    console.log('Dry run only. No Firestore writes were made.');
    console.log(updates.slice(0, 10).map((update) => ({
      document: update.ref.id,
      image_three_exists: false,
      img_three_filename: update.imgThreeFilename,
    })));
    return;
  }

  for (let index = 0; index < updates.length; index += maxBatchSize) {
    const batch = db.batch();

    for (const update of updates.slice(index, index + maxBatchSize)) {
      batch.set(update.ref, {
        image_three_exists: false,
        img_three_filename: update.imgThreeFilename,
      }, { merge: true });
    }

    await batch.commit();
  }

  const verification = await db.collection('coats').get();
  const invalid = verification.docs.filter((document) => {
    const data = document.data();
    return data.image_three_exists !== false
      || typeof data.img_three_filename !== 'string'
      || data.img_three_filename.length === 0;
  });

  if (invalid.length > 0) {
    throw new Error(`Verification failed for ${invalid.length} coat documents.`);
  }

  console.log(`Verified image-three fields on all ${verification.size} coat documents.`);
}

main().catch((error) => {
  console.error('Failed to add coat image-three fields:', error);
  process.exitCode = 1;
});
