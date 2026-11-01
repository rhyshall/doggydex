// Preview by default; --apply removes obsolete coat flags after validating defaults.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { resolveDefaultCoat } = require('../lib/default-coats');
const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', 'utf8'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
const apply = process.argv.includes('--apply');
async function main() {
  try {
    const result = await db.runTransaction(async tx => {
      const [breeds, coats] = await Promise.all([tx.get(db.collection('breeds')), tx.get(db.collection('coats'))]);
      const flagged = coats.docs.filter(d => Object.hasOwn(d.data(), 'first_discovery_default'));
      const affected = [...new Set(flagged.map(d => d.data().breed_id))];
      const defaults = affected.map(id => {
        const breed = breeds.docs.find(d => (d.data().breed_id || d.id) === id);
        assert(breed, `Missing breed ${id}`);
        const coat = resolveDefaultCoat(id, breed.data(), coats.docs.map(d => d.data()));
        assert(coat.image_exists && fs.existsSync(`img/${coat.img_filename}`), `Unavailable default for ${id}`);
        return { breed: id, coat: coat.color_name, coatId: coat.coat_id };
      });
      if (apply && flagged.length) {
        fs.writeFileSync(`reports/first-discovery-defaults-backup-${Date.now()}.json`, JSON.stringify(flagged.map(d => ({ path: d.ref.path, first_discovery_default: d.data().first_discovery_default })), null, 2), { flag: 'wx' });
        for (const doc of flagged) tx.update(doc.ref, { first_discovery_default: FieldValue.delete() });
      }
      return { removed: apply ? flagged.length : 0, candidates: flagged.length, defaults };
    });
    if (apply) {
      const coats = await db.collection('coats').get();
      assert(coats.docs.every(d => !Object.hasOwn(d.data(), 'first_discovery_default')));
    }
    console.log(JSON.stringify({ applied: apply, ...result }, null, 2));
  } finally { await db.terminate(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
