const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const credential = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
assert.equal(credential.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credential) });
const db = getFirestore();
const write = process.argv.includes('--write');
const changes = [
  ['blue', 'black_brindle_white', 'Black Brindle & White'],
  ['brindle', 'brindle_white', 'Brindle & White'],
  ['fawn', 'fawn_white', 'Fawn & White'],
  ['red', 'red_white', 'Red & White'],
];
async function main() {
  const catalogPath = path.join(root, 'data/dog-breeds.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const breed = catalog.breeds.find(b => b.breed_id === 'bull_terrier');
  assert.ok(breed);
  const results = await db.runTransaction(async tx => {
    const rows = [];
    for (const [oldSlug, slug, color] of changes) {
      const oldRef = db.collection('coats').doc(`bull_terrier__${oldSlug}`);
      const newRef = db.collection('coats').doc(`bull_terrier__${slug}`);
      const [oldDoc, newDoc] = await tx.getAll(oldRef, newRef);
      assert.ok(oldDoc.exists || newDoc.exists, `Missing ${oldSlug}`);
      assert.ok(!(oldDoc.exists && newDoc.exists), `Destination already exists: ${slug}`);
      const { updated_at, ...original } = (oldDoc.exists ? oldDoc : newDoc).data();
      assert.equal(original.breed_id, 'bull_terrier');
      const data = { ...original, coat_name: newRef.id, color_name: color };
      for (const suffix of ['', '_two', '_three', '_four', '_five', '_six']) {
        data[`img${suffix}_filename`] = `bull_terrier_${slug}${suffix}.jpg`;
      }
      rows.push({ oldRef, newRef, original, data, oldSlug, slug, needsRename: oldDoc.exists });
    }
    if (write) {
      fs.writeFileSync(path.join(root, `temp/bull-terrier-coat-renames-${Date.now()}.json`), JSON.stringify(rows.map(r => ({ id: r.oldRef.id, data: r.original })), null, 2));
      for (const row of rows) {
        if (!row.needsRename) continue;
        tx.create(row.newRef, { ...row.data, updated_at: FieldValue.serverTimestamp() });
        tx.delete(row.oldRef);
      }
    }
    return rows;
  });
  if (write) {
    for (const row of results) {
      const [oldDoc, newDoc] = await db.getAll(row.oldRef, row.newRef);
      assert.equal(oldDoc.exists, false);
      const { updated_at, ...actual } = newDoc.data();
      assert.deepEqual(actual, row.data);
      const index = breed.coats.findIndex(c => c.coat_id === row.data.coat_id);
      assert.ok(index >= 0);
      breed.coats[index] = row.data;
      for (const suffix of ['', '_two', '_three', '_four', '_five', '_six']) {
        const oldPath = path.join(root, 'img', `bull_terrier_${row.oldSlug}${suffix}.jpg`);
        const newPath = path.join(root, 'img', row.data[`img${suffix}_filename`]);
        if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) fs.copyFileSync(oldPath, newPath);
      }
    }
    breed.coatColors = breed.coats.map(c => c.color_name);
    breed.coatCount = breed.coats.length;
    fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
  }
  console.log(JSON.stringify({ dryRun: !write, coats: results.map(r => r.data) }, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());
