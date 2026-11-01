const fs = require('node:fs');
const assert = require('node:assert/strict');
const size = require('image-size');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', 'utf8'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
const ids = ['shetland_sheepdog__shaded_sable_white', 'shetland_sheepdog__sable_white'];
async function main() {
  const assets = fs.readFileSync('lib/local-image-assets.js', 'utf8');
  const docs = await db.getAll(...ids.map(id => db.doc(`coats/${id}`)));
  const changes = docs.map(doc => {
    assert(doc.exists);
    const before = doc.data(), patch = {};
    assert.equal(before.breed_id, 'shetland_sheepdog');
    for (const suffix of ['', '_two', '_three', '_four', '_five']) {
      const filename = before[`img${suffix}_filename`];
      assert(filename && !filename.includes('/') && !filename.includes('\\'));
      const exists = fs.existsSync(`img/${filename}`);
      if (exists) {
        const dimensions = size(fs.readFileSync(`img/${filename}`));
        assert(dimensions.width > 0 && dimensions.height > 0);
        assert(assets.includes(`require('../img/${filename}')`));
      }
      patch[`image${suffix}_exists`] = exists;
    }
    assert(patch.image_exists);
    return { ref: doc.ref, before, patch };
  });
  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(`reports/shetland-image-backup-${Date.now()}.json`, JSON.stringify(changes.map(c => ({ path: c.ref.path, before: c.before })), null, 2));
  await db.runTransaction(async tx => {
    const current = await tx.getAll(...changes.map(c => c.ref));
    current.forEach((doc, i) => assert.deepEqual(doc.data(), changes[i].before, 'Concurrent edit'));
    changes.forEach(c => tx.update(c.ref, { ...c.patch, updated_at: FieldValue.serverTimestamp() }));
  });
  const saved = await db.getAll(...changes.map(c => c.ref));
  saved.forEach((doc, i) => Object.entries(changes[i].patch).forEach(([key, value]) => assert.equal(doc.data()[key], value)));
  const filename = 'data/dog-breeds.json', catalog = JSON.parse(fs.readFileSync(filename, 'utf8'));
  const breed = catalog.breeds.find(b => b.breed_id === 'shetland_sheepdog');
  changes.forEach(c => {
    const coat = breed.coats.find(coat => coat.coat_name === c.ref.id);
    assert(coat);
    Object.assign(coat, c.patch);
  });
  fs.writeFileSync(filename, JSON.stringify(catalog, null, 2) + '\n');
  console.log(JSON.stringify({ verified: true, coats: changes.map(c => ({ id: c.ref.id, ...c.patch })) }, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());
