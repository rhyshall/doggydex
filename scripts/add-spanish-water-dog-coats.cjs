/* global __dirname */
// Dry run by default; --write adds the two coats and synchronizes the local catalog.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const root = path.resolve(__dirname, '..');
const credential = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS
  || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
assert.equal(credential.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credential) });
const db = getFirestore();
const breedId = 'spanish_water_dog';
const additions = [['black_white', 'Black & White'], ['brown_white', 'Brown & White']];
const write = process.argv.includes('--write');
async function main() {
  const catalogPath = path.join(root, 'data/dog-breeds.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const local = catalog.breeds.find(breed => breed.breed_id === breedId);
  assert.ok(local);
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const result = await db.runTransaction(async tx => {
    const [breed, snapshot] = await Promise.all([tx.get(breedRef), tx.get(coatsRef)]);
    assert.ok(breed.exists);
    let maxId = snapshot.docs.reduce((max, doc) => Number.isInteger(doc.data().coat_id) ? Math.max(max, doc.data().coat_id) : max, 0);
    const existing = snapshot.docs.filter(doc => doc.data().breed_id === breedId);
    const created = [];
    const coats = additions.map(([suffix, color]) => {
      const name = `${breedId}__${suffix}`;
      const found = snapshot.docs.find(doc => doc.id === name);
      if (found) {
        const { updated_at, ...data } = found.data();
        assert.equal(data.breed_id, breedId);
        assert.equal(data.color_name, color);
        return data;
      }
      const normalized = value => String(value).toLowerCase().replace(/\band\b|&|_|\s/g, '');
      assert.ok(!existing.some(doc => normalized(doc.data().color_name) === normalized(color)), `Equivalent coat already exists: ${color}`);
      const data = { coat_id: ++maxId, coat_name: name, breed_id: breedId, color_name: color };
      for (const slot of ['', '_two', '_three', '_four', '_five', '_six']) {
        data[`img${slot}_filename`] = `${breedId}_${suffix}${slot}.jpg`;
        data[`image${slot}_exists`] = false;
      }
      created.push(data);
      return data;
    });
    const count = existing.length + created.length;
    if (write) {
      fs.writeFileSync(path.join(root, `temp/spanish-water-dog-coats-backup-${Date.now()}.json`),
        JSON.stringify({ breed: breed.data(), existing: existing.map(doc => ({ id: doc.id, ...doc.data() })), created }, null, 2), { flag: 'wx' });
      created.forEach(data => tx.create(coatsRef.doc(data.coat_name), { ...data, updated_at: FieldValue.serverTimestamp() }));
      tx.update(breedRef, { coat_count: count, updated_at: FieldValue.serverTimestamp() });
    }
    return { coats, count, created: created.length };
  });
  if (write) {
    for (const data of result.coats) {
      const saved = await coatsRef.doc(data.coat_name).get();
      const { updated_at, ...actual } = saved.data();
      assert.deepEqual(actual, data);
      const index = local.coats.findIndex(coat => coat.coat_name === data.coat_name);
      if (index < 0) local.coats.push(data); else local.coats[index] = data;
    }
    assert.equal((await breedRef.get()).data().coat_count, result.count);
    assert.equal((await coatsRef.where('breed_id', '==', breedId).get()).size, result.count);
    local.coatCount = local.coats.length;
    local.coatColors = [...new Set(local.coats.map(coat => coat.color_name))];
    fs.writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  }
  console.log(JSON.stringify({ dryRun: !write, ...result }, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());
