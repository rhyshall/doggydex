/* eslint-disable no-console */
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const root = path.resolve(__dirname, '..');
const imageDir = path.join(root, 'img');
const serviceAccount = require(path.join(root, 'temp', 'doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'));
const shouldWrite = process.argv.includes('--write');

initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

const imageSlots = [
  { filenameField: 'img_filename', existsField: 'image_exists' },
  { filenameField: 'img_two_filename', existsField: 'image_two_exists' },
  { filenameField: 'img_three_filename', existsField: 'image_three_exists' },
  { filenameField: 'img_four_filename', existsField: 'image_four_exists' },
  { filenameField: 'img_five_filename', existsField: 'image_five_exists' },
  { filenameField: 'img_six_filename', existsField: 'image_six_exists' },
];

async function run() {
  const localFiles = new Set(fs.readdirSync(imageDir));
  const snapshot = await db.collection('coats').get();
  const updates = [];

  for (const doc of snapshot.docs) {
    const data = doc.data() || {};
    const patch = {};

    for (const slot of imageSlots) {
      const filename = typeof data[slot.filenameField] === 'string'
        ? data[slot.filenameField].trim()
        : '';

      if (filename && localFiles.has(filename) && data[slot.existsField] !== true) {
        patch[slot.existsField] = true;
      }
    }

    if (Object.keys(patch).length) updates.push({ ref: doc.ref, docId: doc.id, patch });
  }

  console.log(JSON.stringify({
    mode: shouldWrite ? 'write' : 'dry-run',
    localFiles: localFiles.size,
    firestoreCoats: snapshot.size,
    updates: updates.map(({ docId, patch }) => ({ docId, ...patch })),
  }, null, 2));

  if (!shouldWrite || updates.length === 0) return;
  for (let index = 0; index < updates.length; index += 450) {
    const batch = db.batch();
    for (const update of updates.slice(index, index + 450)) {
      batch.set(update.ref, { ...update.patch, updated_at: FieldValue.serverTimestamp() }, { merge: true });
    }
    await batch.commit();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
