// Use an existing second photo when the primary is missing; preserve both filenames.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const credentials = require(path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
async function main() {
  const apply = process.argv.includes('--apply');
  const files = new Set(fs.readdirSync(path.join(root, 'img')));
  const refs = ['rottweiler__black_tan', 'labrador_retriever__silver'].map(id => db.collection('coats').doc(id));
  await db.runTransaction(async tx => {
    const docs = await tx.getAll(...refs);
    const changes = docs.flatMap(doc => {
      assert.ok(doc.exists);
      const data = doc.data();
      if (files.has(data.img_filename)) return [];
      assert.ok(files.has(data.img_two_filename), `No second photo: ${doc.id}`);
      return [{ ref: doc.ref, before: data, patch: {
        img_filename: data.img_two_filename, image_exists: true,
        img_two_filename: data.img_filename, image_two_exists: false,
      } }];
    });
    console.log(JSON.stringify({ apply, changes: changes.map(c => ({ id: c.ref.id, ...c.patch })) }, null, 2));
    if (apply && changes.length) {
      fs.writeFileSync(path.join(root, `reports/primary-image-repair-backup-${Date.now()}.json`), JSON.stringify(changes.map(c => ({ id: c.ref.id, before: c.before })), null, 2));
      changes.forEach(c => tx.update(c.ref, { ...c.patch, updated_at: FieldValue.serverTimestamp() }));
    }
  });
  if (apply) {
    for (const doc of await db.getAll(...refs)) {
      assert.ok(files.has(doc.data().img_filename));
      assert.equal(doc.data().image_exists, true);
    }
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.terminate());
