const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const credentials = require('../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
const write = process.argv.includes('--write');

async function main() {
  const ref = db.doc('coats/havanese__blonde');
  const before = await db.runTransaction(async transaction => {
    const coats = await transaction.get(db.collection('coats').where('breed_id', '==', 'havanese'));
    const source = coats.docs.find(doc => doc.id === ref.id);
    assert(source, 'Source coat is missing');
    const data = source.data();
    assert.equal(data.coat_id, 291);
    assert(['Blonde', 'Gold'].includes(data.color_name));
    assert(!coats.docs.some(doc => doc.id !== ref.id && /^gold$/i.test(doc.data().color_name)), 'Another Gold coat already exists');
    // Document keys are stored in player unlocks; retain them and the working images.
    if (write && data.color_name !== 'Gold') {
      fs.writeFileSync(`temp/havanese-gold-backup-${Date.now()}.json`, JSON.stringify(data, null, 2));
      transaction.update(ref, { color_name: 'Gold', updated_at: FieldValue.serverTimestamp() });
    }
    return data;
  });
  if (write) {
    const actual = (await ref.get()).data();
    const { updated_at: oldTime, ...oldFields } = before;
    const { updated_at: newTime, ...newFields } = actual;
    assert.deepEqual(newFields, { ...oldFields, color_name: 'Gold' });
    const file = 'data/dog-breeds.json';
    const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
    const breed = catalog.breeds.find(b => b.breed_id === 'havanese');
    assert(breed);
    const coat = breed.coats.find(c => c.coat_id === 291);
    assert(coat);
    coat.color_name = 'Gold';
    breed.coatColors = breed.coatColors.map(color => color === 'Blonde' ? 'Gold' : color);
    fs.writeFileSync(file, JSON.stringify(catalog, null, 2) + '\n');
  }
  console.log(JSON.stringify({ verified: write, document: ref.path, coat_id: before.coat_id, color_name: 'Gold' }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());
