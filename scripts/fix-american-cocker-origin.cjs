const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', 'utf8'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
const apply = process.argv.includes('--apply');
(async () => {
  try {
    const result = await db.runTransaction(async tx => {
      const ref = db.doc('breeds/american_cocker_spaniel');
      const snapshot = await tx.get(ref);
      assert(snapshot.exists, 'American Cocker Spaniel is missing');
      const before = { origin_country: snapshot.data().origin_country ?? null };
      const after = { origin_country: 'United States' };
      const changed = before.origin_country !== after.origin_country;
      if (apply && changed) {
        fs.writeFileSync(`reports/american-cocker-origin-backup-${Date.now()}.json`, JSON.stringify({ before, after }, null, 2));
        tx.update(ref, after);
      }
      return { before, after, changed };
    });
    if (apply) assert.equal((await db.doc('breeds/american_cocker_spaniel').get()).data().origin_country, 'United States');
    console.log(JSON.stringify({ applied: apply, ...result }));
  } finally { await db.terminate(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
