/* eslint-disable no-console */
// Add fifth-image metadata to every Firestore coat document.
// Usage: node scripts/add-coat-image-five-fields.js [--dry-run]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('node:path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const dryRun = process.argv.includes('--dry-run');
const maxBatchSize = 450;

function getFifthImageFilename(data, documentId) {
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

  return `${stem}_five${extension}`;
}

async function main() {
  const coatsRef = db.collection('coats');
  const snapshot = await coatsRef.get();
  const updates = snapshot.docs.map((document) => ({
    ref: document.ref,
    imgFiveFilename: getFifthImageFilename(document.data(), document.id),
  }));

  console.log(`Coat documents scanned: ${snapshot.size}`);
  console.log(`Coat documents to update: ${updates.length}`);

  if (dryRun) {
    console.log('Dry run only. No Firestore writes were made.');
    console.log(updates.slice(0, 10).map((update) => ({
      document: update.ref.id,
      image_five_exists: false,
      img_five_filename: update.imgFiveFilename,
    })));
    return;
  }

  for (let index = 0; index < updates.length; index += maxBatchSize) {
    const batch = db.batch();

    for (const update of updates.slice(index, index + maxBatchSize)) {
      batch.update(update.ref, {
        image_five_exists: false,
        img_five_filename: update.imgFiveFilename,
      });
    }

    await batch.commit();
  }

  const verification = await coatsRef.get();
  const invalid = verification.docs.filter((document) => {
    const data = document.data();
    return data.image_five_exists !== false
      || data.img_five_filename !== getFifthImageFilename(data, document.id);
  });

  if (invalid.length > 0) {
    throw new Error(`Verification failed for ${invalid.length} coat documents.`);
  }

  console.log(`Verified fifth-image fields on all ${verification.size} coat documents.`);
}

main().catch((error) => {
  console.error('Failed to add coat fifth-image fields:', error);
  process.exitCode = 1;
});
