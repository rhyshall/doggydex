// Only image*_exists fields may be written. Filenames and timestamps stay intact.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const credential = require('../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
assert.equal(credential.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credential) });
const db = getFirestore();
const suffixes = ['', '_two', '_three', '_four', '_five', '_six'];
const baseline = require('../temp/image-catalog-snapshot.json');
const files = new Set(fs.readdirSync('img'));
const assetSource = fs.readFileSync('lib/local-image-assets.js', 'utf8');
async function main() {
  const changes = baseline.coats.map(coat => {
    const patch = {};
    for (const suffix of suffixes) {
      const filename = coat[`img${suffix}_filename`];
      const flag = `image${suffix}_exists`;
      const exists = files.has(filename);
      if (exists) {
        assert(fs.statSync(`img/${filename}`).size > 0);
        assert(assetSource.includes(`require('../img/${filename}')`));
      }
      if (coat[flag] !== exists) patch[flag] = exists;
    }
    return { id: coat.documentId, patch };
  }).filter(c => Object.keys(c.patch).length);
  console.log(JSON.stringify({ documents: changes.length, flags: changes.reduce((sum, c) => sum + Object.keys(c.patch).length, 0) }));
  if (!process.argv.includes('--apply')) return;
  fs.writeFileSync(`temp/image-flags-only-backup-${Date.now()}.json`, JSON.stringify(baseline, null, 2), { flag: 'wx' });
  assert(changes.length <= 450);
  if (changes.length) await db.runTransaction(async tx => {
    const docs = await tx.getAll(...changes.map(c => db.doc(`coats/${c.id}`)));
    docs.forEach((doc, i) => {
      const original = baseline.coats.find(c => c.documentId === doc.id);
      const { documentId, ...expected } = original;
      assert.deepEqual(JSON.parse(JSON.stringify(doc.data())), expected, `Concurrent edit: ${doc.id}`);
      assert(Object.keys(changes[i].patch).every(k => /^image(?:_two|_three|_four|_five|_six)?_exists$/.test(k)));
    });
    changes.forEach(c => tx.update(db.doc(`coats/${c.id}`), c.patch));
  });
  const [coats, breeds] = await Promise.all([db.collection('coats').get(), db.collection('breeds').get()]);
  assert.equal(coats.size, baseline.coats.length);
  for (const doc of coats.docs) {
    const before = baseline.coats.find(c => c.documentId === doc.id);
    const { documentId, ...expected } = before;
    Object.assign(expected, changes.find(c => c.id === doc.id)?.patch);
    assert.deepEqual(JSON.parse(JSON.stringify(doc.data())), expected, `Unexpected field change: ${doc.id}`);
    for (const suffix of suffixes) assert.equal(doc.data()[`image${suffix}_exists`], files.has(doc.data()[`img${suffix}_filename`]));
  }
  for (const doc of breeds.docs) {
    const { documentId, ...expected } = baseline.breeds.find(b => b.documentId === doc.id);
    assert.deepEqual(JSON.parse(JSON.stringify(doc.data())), expected, `Breed changed: ${doc.id}`);
  }
  const saved = { breeds: breeds.docs.map(d => ({ documentId: d.id, ...d.data() })), coats: coats.docs.map(d => ({ documentId: d.id, ...d.data() })) };
  fs.writeFileSync('temp/image-catalog-snapshot.json', JSON.stringify(saved, null, 2));
  const catalog = JSON.parse(fs.readFileSync('data/dog-breeds.json', 'utf8'));
  for (const breed of catalog.breeds) for (const coat of breed.coats || []) {
    const live = saved.coats.find(c => c.coat_id === coat.coat_id && c.breed_id === breed.breed_id);
    assert(live, `Missing Firestore coat: ${coat.coat_name}`);
    for (const suffix of suffixes) {
      coat[`img${suffix}_filename`] = live[`img${suffix}_filename`];
      coat[`image${suffix}_exists`] = live[`image${suffix}_exists`];
    }
  }
  fs.writeFileSync('data/dog-breeds.json', JSON.stringify(catalog, null, 2) + '\n');
  console.log('Verified: only availability flags changed in Firestore; bundled image metadata synchronized.');
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.terminate());
