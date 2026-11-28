const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const catalog = require('../data/dog-breeds.json');
const fact = catalog.breeds.find(breed => breed.breed_id === 'afghan_hound').funFact;
// Source: https://www.akc.org/dog-breeds/afghan-hound/
const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', 'utf8'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
const apply = process.argv.includes('--apply');
(async () => {
  try {
    const ref = db.doc('breeds/afghan_hound');
    const result = await db.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      assert(snapshot.exists, 'Afghan Hound is missing');
      const before = snapshot.data().fun_fact ?? null;
      if (apply && before !== fact) {
        fs.mkdirSync('reports', { recursive: true });
        fs.writeFileSync(`reports/afghan-hound-fact-backup-${Date.now()}.json`, JSON.stringify({ path: ref.path, before, after: fact }, null, 2));
        tx.update(ref, { fun_fact: fact });
      }
      return { before, after: fact, changed: before !== fact };
    });
    if (apply) assert.equal((await ref.get()).data().fun_fact, fact);
    console.log(JSON.stringify({ applied: apply, ...result }));
  } finally { await db.terminate(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
