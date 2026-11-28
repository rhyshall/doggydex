/* global __dirname */
// Rename the displayed coat color while preserving IDs and existing image paths.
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
const breedId = 'american_staffordshire_terrier';
const color = process.argv.find(arg => arg.startsWith('--color='))?.split('=')[1] || 'red';
const coatIds = { red: 32, blue: 29, black: 28 };
assert.ok(Object.hasOwn(coatIds, color), 'Expected --color=red, blue, or black');
const coatId = coatIds[color];
const oldLabel = color[0].toUpperCase() + color.slice(1);
const newLabel = `${oldLabel} & White`;
const coatName = `${breedId}__${color}`;
const write = process.argv.includes('--write');
async function main() {
  const catalogPath = path.join(root, 'data/dog-breeds.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const local = catalog.breeds.find(breed => breed.breed_id === breedId);
  const localCoat = local?.coats.find(coat => coat.coat_name === coatName);
  assert.equal(localCoat?.coat_id, coatId);
  const breedRef = db.collection('breeds').doc(breedId);
  const coatRef = db.collection('coats').doc(coatName);
  const expected = await db.runTransaction(async tx => {
    const [breed, coat] = await tx.getAll(breedRef, coatRef);
    assert.ok(breed.exists && coat.exists);
    const data = coat.data();
    assert.equal(data.breed_id, breedId);
    assert.equal(data.coat_id, coatId);
    assert.ok([oldLabel, newLabel].includes(data.color_name));
    if (write) {
      fs.writeFileSync(path.join(root, `temp/amstaff-${color}-coat-backup-${Date.now()}.json`),
        JSON.stringify({ breed: breed.data(), coat: data }, null, 2), { flag: 'wx' });
      tx.update(coatRef, { color_name: newLabel, updated_at: FieldValue.serverTimestamp() });
      const patch = {};
      if (Array.isArray(breed.data().coatColors)) patch.coatColors = breed.data().coatColors.map(label => label === oldLabel ? newLabel : label);
      if (breed.data().default_unlock_coat === coatId) patch.default_unlock_coat_name = newLabel;
      if (Object.keys(patch).length) tx.update(breedRef, { ...patch, updated_at: FieldValue.serverTimestamp() });
    }
    const { updated_at, ...rest } = data;
    return { ...rest, color_name: newLabel };
  });
  if (write) {
    const { updated_at, ...actual } = (await coatRef.get()).data();
    assert.deepEqual(actual, expected);
    localCoat.color_name = newLabel;
    local.coatColors = local.coatColors.map(label => label === oldLabel ? newLabel : label);
    if (local.default_unlock_coat === coatId) local.default_unlock_coat_name = newLabel;
    fs.writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  }
  console.log(JSON.stringify({ dryRun: !write, coat_id: expected.coat_id, color_name: expected.color_name, image: expected.img_filename }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());
