const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { decodeTrainerPaths } = require('../lib/trainer-path-config');
const { createTrainerPathRules } = require('../lib/trainer-path-rules');

async function main() {
  const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8'));
  assert.equal(credentials.project_id, 'doggydex-f83a1');
  initializeApp({ credential: cert(credentials) });
  const db = getFirestore(), apply = process.argv.includes('--apply');
  try {
    const result = await db.runTransaction(async tx => {
      const [paths, breeds] = await Promise.all([tx.get(db.collection('trainerPaths')), tx.get(db.collection('breeds'))]);
      const documents = Object.fromEntries(paths.docs.map(d => [d.id, d.data()]));
      const tiers = documents.adventurer.tiers;
      const setter = tiers.find(t => t.entries.includes('irish_setter'));
      const malamute = tiers.find(t => t.entries.includes('alaskan_malamute'));
      const alreadyApplied = setter?.number === 2 && malamute?.number === 1;
      const before = { irishSetter: setter?.number, alaskanMalamute: malamute?.number };
      if (!alreadyApplied) {
        assert.equal(setter?.number, 1, 'Unexpected live Irish Setter tier');
        assert.equal(malamute?.number, 2, 'Unexpected live Alaskan Malamute tier');
        setter.entries[setter.entries.indexOf('irish_setter')] = 'alaskan_malamute';
        malamute.entries[malamute.entries.indexOf('alaskan_malamute')] = 'irish_setter';
      }
      const config = decodeTrainerPaths(documents, Object.fromEntries(breeds.docs.map(d => [d.id, d.data()])));
      const rules = createTrainerPathRules(config);
      assert(!rules.openingPool('adventurer', 'tier1', []).includes('irish_setter'));
      assert(rules.openingPool('adventurer', 'tier1', []).includes('alaskan_malamute'));
      assert(rules.openingPool('adventurer', 'future', []).includes('irish_setter'));
      if (apply && !alreadyApplied) tx.update(db.doc('trainerPaths/adventurer'), { tiers });
      return { before, after: { irishSetter: 2, alaskanMalamute: 1 }, applied: apply, writes: apply && !alreadyApplied ? 1 : 0, playerWrites: 0 };
    });
    if (apply) {
      const saved = (await db.doc('trainerPaths/adventurer').get()).data();
      assert.equal(saved.tiers.find(t => t.entries.includes('irish_setter')).number, 2);
      assert.equal(saved.tiers.find(t => t.entries.includes('alaskan_malamute')).number, 1);
      result.verified = true;
      fs.writeFileSync(path.join(__dirname, '../reports/adventurer-setter-swap-applied.json'), JSON.stringify(result, null, 2) + '\n');
    }
    console.log(JSON.stringify(result));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
