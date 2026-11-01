/* eslint-disable no-console */
// Ensure every Firestore coat document has metadata for five image slots.
// Existing valid values are preserved; missing or invalid fields are repaired.
// Usage: node scripts/ensure-five-coat-image-fields.js [--dry-run]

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
const imageSlots = [
  { existsField: 'image_exists', filenameField: 'img_filename', suffix: '' },
  { existsField: 'image_two_exists', filenameField: 'img_two_filename', suffix: '_two' },
  { existsField: 'image_three_exists', filenameField: 'img_three_filename', suffix: '_three' },
  { existsField: 'image_four_exists', filenameField: 'img_four_filename', suffix: '_four' },
  { existsField: 'image_five_exists', filenameField: 'img_five_filename', suffix: '_five' },
];

function defaultFirstFilename(documentId) {
  return `${documentId.replace('__', '_')}.jpg`;
}

function filenameForSlot(firstFilename, suffix) {
  if (!suffix) return firstFilename;
  const extensionIndex = firstFilename.lastIndexOf('.');
  const stem = extensionIndex > 0 ? firstFilename.slice(0, extensionIndex) : firstFilename;
  const extension = extensionIndex > 0 ? firstFilename.slice(extensionIndex) : '.jpg';
  return `${stem}${suffix}${extension}`;
}

function getRepairs(document) {
  const data = document.data();
  const currentFirstFilename = typeof data.img_filename === 'string'
    ? data.img_filename.trim()
    : '';
  const firstFilename = currentFirstFilename || defaultFirstFilename(document.id);
  const repairs = {};

  imageSlots.forEach(({ existsField, filenameField, suffix }) => {
    if (typeof data[existsField] !== 'boolean') repairs[existsField] = false;
    if (typeof data[filenameField] !== 'string' || !data[filenameField].trim()) {
      repairs[filenameField] = filenameForSlot(firstFilename, suffix);
    }
  });

  return repairs;
}

function getInvalidFields(document) {
  const data = document.data();
  return imageSlots.flatMap(({ existsField, filenameField }) => {
    const invalid = [];
    if (typeof data[existsField] !== 'boolean') invalid.push(existsField);
    if (typeof data[filenameField] !== 'string' || !data[filenameField].trim()) {
      invalid.push(filenameField);
    }
    return invalid;
  });
}

async function main() {
  const coatsRef = db.collection('coats');
  const snapshot = await coatsRef.get();
  const updates = snapshot.docs
    .map((document) => ({ document, repairs: getRepairs(document) }))
    .filter(({ repairs }) => Object.keys(repairs).length > 0);

  console.log(`Coat documents scanned: ${snapshot.size}`);
  console.log(`Coat documents requiring updates: ${updates.length}`);
  console.log(`Fields requiring repair: ${updates.reduce((sum, update) => sum + Object.keys(update.repairs).length, 0)}`);

  if (dryRun) {
    console.log('Dry run only. No Firestore writes were made.');
    console.log(updates.slice(0, 10).map(({ document, repairs }) => ({
      document: document.id,
      repairs,
    })));
    return;
  }

  for (let index = 0; index < updates.length; index += maxBatchSize) {
    const batch = db.batch();
    updates.slice(index, index + maxBatchSize).forEach(({ document, repairs }) => {
      batch.update(document.ref, repairs);
    });
    await batch.commit();
  }

  const verification = await coatsRef.get();
  const invalid = verification.docs
    .map((document) => ({ document: document.id, fields: getInvalidFields(document) }))
    .filter(({ fields }) => fields.length > 0);

  if (invalid.length > 0) {
    console.error(invalid.slice(0, 20));
    throw new Error(`Verification failed for ${invalid.length} coat documents.`);
  }

  console.log(`Verified all ten image metadata fields on ${verification.size} coat documents.`);
}

main().catch((error) => {
  console.error('Failed to ensure five coat image fields:', error);
  process.exitCode = 1;
});
