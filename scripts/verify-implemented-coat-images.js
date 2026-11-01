/* eslint-disable no-undef */
// Verify every Firestore coat image marked as existing has its image locally.
// Usage: node scripts/verify-implemented-coat-images.js

const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const root = path.resolve(__dirname, '..');
const imageDirectory = path.join(root, 'img');
const serviceAccount = require(path.join(
  root,
  'temp',
  'doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function verify() {
  const localFiles = fs.readdirSync(imageDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
  const exactNames = new Set(localFiles);
  const namesByLowercase = new Map();

  localFiles.forEach((filename) => {
    const key = filename.toLowerCase();
    const matches = namesByLowercase.get(key) || [];
    matches.push(filename);
    namesByLowercase.set(key, matches);
  });

  const snapshot = await db.collection('coats').get();
  const invalidFilenames = [];
  const missingFiles = [];
  const caseMismatches = [];
  const referencedFilenames = new Set();
  let verified = 0;

  const imageFields = [
    ['image_exists', 'img_filename'],
    ['image_two_exists', 'img_two_filename'],
    ['image_three_exists', 'img_three_filename'],
    ['image_four_exists', 'img_four_filename'],
    ['image_five_exists', 'img_five_filename'],
    ['image_six_exists', 'img_six_filename'],
  ];

  snapshot.forEach((doc) => {
    const data = doc.data();

    imageFields.forEach(([existsField, filenameField]) => {
      if (typeof data[filenameField] === 'string' && data[filenameField].trim()) {
        referencedFilenames.add(data[filenameField]);
      }
      if (data[existsField] !== true) return;

      const filename = data[filenameField];
      if (typeof filename !== 'string' || !filename.trim() || path.basename(filename) !== filename) {
        invalidFilenames.push({
          document_id: doc.id,
          field: filenameField,
          filename: filename ?? null,
        });
        return;
      }

      if (exactNames.has(filename)) {
        verified += 1;
        return;
      }

      const caseInsensitiveMatches = namesByLowercase.get(filename.toLowerCase());
      if (caseInsensitiveMatches) {
        caseMismatches.push({
          document_id: doc.id,
          field: filenameField,
          filename,
          local_filenames: caseInsensitiveMatches,
        });
        return;
      }

      missingFiles.push({ document_id: doc.id, field: filenameField, filename });
    });
  });

  const unreferencedDogImages = localFiles.filter((filename) => (
    /\.jpe?g$/i.test(filename)
    && !/^decoy\d+\.jpe?g$/i.test(filename)
    && !['background.jpg', 'paw-shield.jpg'].includes(filename)
    && !referencedFilenames.has(filename)
  ));

  console.log(JSON.stringify({
    coat_documents: snapshot.size,
    implemented_images: verified + missingFiles.length + invalidFilenames.length + caseMismatches.length,
    exact_local_matches: verified,
    missing_files: missingFiles,
    invalid_filenames: invalidFilenames,
    case_mismatches: caseMismatches,
    unreferenced_dog_images: unreferencedDogImages,
  }, null, 2));

  if (missingFiles.length || invalidFilenames.length || caseMismatches.length) {
    process.exitCode = 2;
  }
}

verify().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
