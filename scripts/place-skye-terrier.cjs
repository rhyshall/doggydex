const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { decodeTrainerPaths } = require('../lib/trainer-path-config');
const { config } = require('../lib/trainer-path-rules');
const breed = require('../data/dog-breeds.json').breeds.find(b => b.breed_id === 'skye_terrier');
async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  const apply = process.argv.includes('--apply');
  try {
    for (const coat of breed.coats) assert(fs.existsSync(path.join(__dirname, '../img', coat.img_filename)));
    const result = await db.runTransaction(async tx => {
      const [paths, breeds, coats] = await Promise.all([
        tx.get(db.collection('trainerPaths')), tx.get(db.collection('breeds')),
        tx.get(db.collection('coats').where('breed_id', '==', 'skye_terrier')),
      ]);
      const documents = Object.fromEntries(paths.docs.map(d => [d.id, d.data()]));
      const catalog = Object.fromEntries(breeds.docs.map(d => [d.id, d.data()]));
      assert.equal(catalog.skye_terrier.class, 'sleuth');
      assert.equal(coats.size, 4);
      for (const id of ['companion', 'sleuth', 'adventurer']) {
        const tiers = documents[id].tiers;
        assert(tiers.every(t => t.number === 15 || !t.entries.includes('skye_terrier')));
        const tier = tiers.find(t => t.number === 15);
        if (!tier.entries.includes('skye_terrier')) { tier.entries.push('skye_terrier'); tier.size++; }
        assert.deepEqual(tier, config.paths[id].tiers[14], 'Live Tier 15 differs from reviewed configuration');
      }
      catalog.skye_terrier.tier_unassigned = false;
      const validated = decodeTrainerPaths(documents, catalog);
      assert(!validated.unplaced.includes('skye_terrier'));
      for (const coat of breed.coats) {
        const saved = coats.docs.find(d => d.id === coat.coat_name);
        assert(saved && saved.data().img_filename === coat.img_filename);
      }
      if (apply) {
        for (const id of ['companion', 'sleuth', 'adventurer']) tx.update(db.doc(`trainerPaths/${id}`), { tiers: documents[id].tiers });
        tx.update(db.doc('breeds/skye_terrier'), { tier_unassigned: FieldValue.delete() });
        for (const coat of breed.coats) tx.update(db.doc(`coats/${coat.coat_name}`), { image_exists: true });
      }
      return { applied: apply, tier: 15, level: validated.unlockLevels[14], paths: ['companion', 'sleuth', 'adventurer'], slotsPerTier: 8, playerWrites: 0 };
    });
    if (apply) {
      const paths = await db.getAll(...result.paths.map(id => db.doc(`trainerPaths/${id}`)));
      for (const doc of paths) assert.deepEqual(doc.data().tiers[14], config.paths[doc.id].tiers[14]);
      assert(!(await db.doc('breeds/skye_terrier').get()).data().tier_unassigned);
      const coats = await db.collection('coats').where('breed_id', '==', 'skye_terrier').get();
      assert(coats.docs.every(doc => doc.data().image_exists === true));
      result.verified = true;
      fs.writeFileSync(path.join(__dirname, '../reports/skye-terrier-placement.json'), JSON.stringify(result, null, 2) + '\n');
    }
    console.log(JSON.stringify(result, null, 2));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
