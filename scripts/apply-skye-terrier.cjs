// Dry run by default; --apply creates only the five Skye Terrier documents.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { decodeTrainerPaths } = require('../lib/trainer-path-config');
const manifest = require('../reports/skye-terrier-catalog.json');
const apply = process.argv.includes('--apply');
async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  try {
    assert.equal(manifest.documents.length, 5);
    assert(manifest.documents.every(d => d.path === 'breeds/skye_terrier' || /^coats\/skye_terrier__(black|gray|cream|fawn)$/.test(d.path)));
    const result = await db.runTransaction(async tx => {
      const [breeds, coats, paths] = await Promise.all(['breeds', 'coats', 'trainerPaths'].map(name => tx.get(db.collection(name))));
      const existing = new Map([...breeds.docs, ...coats.docs].map(d => [d.ref.path, d.data()]));
      const linked = coats.docs.filter(d => d.data().breed_id === 'skye_terrier');
      assert(linked.every(d => manifest.documents.some(item => item.path === d.ref.path)), 'Unexpected Skye Terrier coats; refusing to alter them');
      const pending = [];
      for (const item of manifest.documents) {
        const prior = existing.get(item.path);
        if (prior) {
          for (const [key, value] of Object.entries(item.data)) assert.deepEqual(prior[key], value, `Existing field differs: ${item.path}/${key}`);
          continue;
        }
        const numeric = item.path.startsWith('breeds/') ? 'id' : 'coat_id';
        const docs = numeric === 'id' ? breeds.docs : coats.docs;
        assert(!docs.some(d => d.data()[numeric] === item.data[numeric]), `Numeric ID collision: ${item.data[numeric]}`);
        pending.push(item);
      }
      const merged = Object.fromEntries(breeds.docs.map(d => [d.id, d.data()]));
      merged.skye_terrier = manifest.documents[0].data;
      const config = decodeTrainerPaths(Object.fromEntries(paths.docs.map(d => [d.id, d.data()])), merged);
      assert(config.unplaced.includes('skye_terrier'));
      if (apply) for (const item of pending) tx.create(db.doc(item.path), { ...item.data, updated_at: FieldValue.serverTimestamp() });
      return { applied: apply, writes: apply ? pending.length : 0, plannedWrites: pending.length, totalBreeds: Object.keys(merged).length, coats: ['Black', 'Gray', 'Cream', 'Fawn'], tier: null };
    });
    if (apply) {
      const saved = await db.getAll(...manifest.documents.map(d => db.doc(d.path)));
      saved.forEach((d, i) => { assert(d.exists); for (const [key, value] of Object.entries(manifest.documents[i].data)) assert.deepEqual(d.data()[key], value); });
      assert.equal((await db.collection('coats').where('breed_id', '==', 'skye_terrier').get()).size, 4);
      result.verified = true;
      fs.writeFileSync(path.join(__dirname, '../reports/skye-terrier-applied.json'), JSON.stringify(result, null, 2) + '\n');
    }
    console.log(JSON.stringify(result, null, 2));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
