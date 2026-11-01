/* eslint-disable no-console */
// Add sixth-image metadata without overwriting existing values.
// Usage: node scripts/add-coat-image-six-fields.js [--dry-run]
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('node:path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

function missingFields(data, documentId) {
  const fields = {};
  if (!Object.hasOwn(data, 'image_six_exists')) fields.image_six_exists = false;
  if (!Object.hasOwn(data, 'img_six_filename')) {
    const first = typeof data.img_filename === 'string' ? data.img_filename.trim() : '';
    if (!first) throw new Error(`Coat ${documentId} is missing img_filename.`);
    const dot = first.lastIndexOf('.');
    fields.img_six_filename = dot > 0
      ? `${first.slice(0, dot)}_six${first.slice(dot)}`
      : `${first}_six.jpg`;
  }
  return fields;
}

async function main() {
  const coats = db.collection('coats');
  const snapshot = await coats.get();
  const updates = snapshot.docs.map((doc) => ({
    doc, fields: missingFields(doc.data(), doc.id),
  })).filter(({ fields }) => Object.keys(fields).length);
  console.log(`Coat documents scanned: ${snapshot.size}`);
  console.log(`Coat documents to update: ${updates.length}`);
  if (process.argv.includes('--dry-run')) {
    console.log(updates.slice(0, 5).map(({ doc, fields }) => ({ document: doc.id, ...fields })));
    console.log('Dry run only. No Firestore writes were made.');
    return;
  }
  for (let index = 0; index < updates.length; index += 450) {
    const batch = db.batch();
    for (const { doc, fields } of updates.slice(index, index + 450)) {
      batch.update(doc.ref, fields, { lastUpdateTime: doc.updateTime });
    }
    await batch.commit();
  }
  const verification = await coats.get();
  const invalid = verification.docs.filter((doc) => {
    const data = doc.data();
    return typeof data.image_six_exists !== 'boolean'
      || typeof data.img_six_filename !== 'string' || !data.img_six_filename.trim();
  });
  if (invalid.length) throw new Error(`Verification failed for ${invalid.length} coats.`);
  console.log(`Verified sixth-image fields on all ${verification.size} coat documents.`);
}

main().catch((error) => {
  console.error('Failed to add sixth-image fields:', error);
  process.exitCode = 1;
});
