/* global __dirname */
// Dry run by default; --write creates the coat and synchronizes the local entry.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { initializeApp, cert, getApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const root = path.resolve(__dirname, '..');
initializeApp({ credential: cert(JSON.parse(fs.readFileSync(
  process.env.GOOGLE_APPLICATION_CREDENTIALS
    || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8',
))) });
const db = getFirestore();
const breedId = 'shetland_sheepdog';
const coatName = `${breedId}__shaded_sable_white`;
const shouldWrite = process.argv.includes('--write');

async function main() {
  assert.equal(getApp().options.credential.projectId, 'doggydex-f83a1', 'Wrong project');
  const catalogPath = path.join(root, 'data/dog-breeds.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const localBreed = catalog.breeds.find((breed) => breed.breed_id === breedId);
  assert.ok(localBreed, 'Local Shetland Sheepdog entry is missing.');
  const breedRef = db.collection('breeds').doc(breedId);
  const coatsRef = db.collection('coats');
  const coatRef = coatsRef.doc(coatName);
  const expected = await db.runTransaction(async (transaction) => {
    const [breed, coats] = await Promise.all([transaction.get(breedRef), transaction.get(coatsRef)]);
    assert.ok(breed.exists, 'Shetland Sheepdog breed does not exist.');
    const existing = coats.docs.find((doc) => doc.id === coatName);
    if (existing) {
      assert.equal(existing.data().breed_id, breedId);
      assert.equal(existing.data().color_name, 'Shaded Sable & White');
      const { updated_at, ...data } = existing.data();
      return { data, coatCount: coats.docs.filter((doc) => doc.data().breed_id === breedId).length, created: false };
    }
    assert.ok(!coats.docs.some((doc) => doc.data().breed_id === breedId
      && /shaded[ _]+sable(?:\s*&\s*|\s+and\s+|[_\s]+)white/i.test(doc.data().color_name || '')), 'Equivalent coat already exists under another ID.');
    const localMax = Math.max(0, ...catalog.breeds.flatMap(b => b.coats || []).map(c => Number(c.coat_id) || 0));
    const maxId = coats.docs.reduce((max, doc) => Number.isInteger(doc.data().coat_id) ? Math.max(max, doc.data().coat_id) : max, localMax);
    const data = { coat_id: maxId + 1, coat_name: coatName, breed_id: breedId, color_name: 'Shaded Sable & White' };
    for (const suffix of ['', '_two', '_three', '_four', '_five']) {
      data[`img${suffix}_filename`] = `${breedId}_shaded_sable_white${suffix}.jpg`;
      data[`image${suffix}_exists`] = false;
    }
    const coatCount = coats.docs.filter((doc) => doc.data().breed_id === breedId).length + 1;
    if (shouldWrite) {
      transaction.create(coatRef, { ...data, updated_at: FieldValue.serverTimestamp() });
      transaction.update(breedRef, { coat_count: coatCount, updated_at: FieldValue.serverTimestamp() });
    }
    return { data, coatCount, created: shouldWrite };
  });
  if (shouldWrite) {
    const [breed, coat] = await db.getAll(breedRef, coatRef);
    const { updated_at, ...actual } = coat.data();
    assert.deepEqual(actual, expected.data);
    assert.equal(breed.data().coat_count, expected.coatCount);
    const linkedCoats = await coatsRef.where('breed_id', '==', breedId).get();
    assert.equal(linkedCoats.size, expected.coatCount);
    const localIndex = localBreed.coats.findIndex((entry) => entry.coat_name === coatName);
    if (localIndex < 0) localBreed.coats.push(expected.data);
    else localBreed.coats[localIndex] = expected.data;
    localBreed.coatCount = localBreed.coats.length;
    if (!localBreed.coatColors.includes(expected.data.color_name)) localBreed.coatColors.push(expected.data.color_name);
    fs.writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  }
  console.log(JSON.stringify({ dryRun: !shouldWrite, ...expected }, null, 2));
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());

