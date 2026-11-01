const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { decodeTrainerPaths } = require('../lib/trainer-path-config');
const tier = require('../data/trainer-path-sources/legendary-tier.json');
const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', 'utf8'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
const ids = ['kai_ken', 'hokkaido'];
const patch = { class: 'all', classes: ['companion', 'sleuth', 'adventurer'], trainer_path_excluded: false, trainer_path_version: 3 };
async function main() {
  const apply = process.argv.includes('--apply');
  const report = await db.runTransaction(async tx => {
    const [bs, ps] = await Promise.all([tx.get(db.collection('breeds')), tx.get(db.collection('trainerPaths'))]);
    const breeds = Object.fromEntries(bs.docs.map(d => [d.id, d.data()]));
    const paths = Object.fromEntries(ps.docs.map(d => [d.id, d.data()]));
    assert(paths.settings);
    assert.deepEqual(paths.settings.legendaryTier.slots.filter(s => !ids.includes(s.breedId)), tier.slots.filter(s => !ids.includes(s.breedId)), 'Existing legendary assignments changed');
    const before = { breeds: Object.fromEntries(ids.map(id => { assert(breeds[id]); return [id, breeds[id]]; })), settings: paths.settings };
    for (const id of ids) breeds[id] = { ...breeds[id], ...patch };
    paths.settings = { ...paths.settings, legendaryTier: tier };
    decodeTrainerPaths(paths, breeds);
    if (apply) {
      fs.writeFileSync(`reports/shared-legendary-backup-${Date.now()}.json`, JSON.stringify(before, null, 2) + '\n', { flag: 'wx' });
      for (const id of ids) tx.update(db.doc(`breeds/${id}`), { ...patch, updated_at: FieldValue.serverTimestamp() });
      tx.update(db.doc('trainerPaths/settings'), { legendaryTier: tier });
    }
    return { applied: apply, breedIds: ids, patch, legendaryTier: tier };
  });
  if (apply) {
    const docs = await db.getAll(...ids.map(id => db.doc(`breeds/${id}`)), db.doc('trainerPaths/settings'));
    for (const d of docs.slice(0, 2)) for (const [key, value] of Object.entries(patch)) assert.deepEqual(d.data()[key], value);
    assert.deepEqual(docs[2].data().legendaryTier, tier);
    report.verified = true;
  }
  fs.writeFileSync(`reports/shared-legendary-${apply ? 'applied' : 'plan'}.json`, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.terminate());
