const fs = require('fs');
const assert = require('node:assert/strict');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const credentials = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS || 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json', 'utf8'));
assert.equal(credentials.project_id, 'doggydex-f83a1');
initializeApp({ credential: cert(credentials) });
const db = getFirestore();
(async () => {
  try {
    const result = await db.runTransaction(async tx => {
      const breed = await tx.get(db.doc('breeds/poodle'));
      const coats = await tx.get(db.collection('coats').where('breed_id', '==', 'poodle'));
      assert(breed.exists);
      const white = coats.docs.filter(d => d.data().coat_id === 407 && d.data().color_name === 'White');
      assert.equal(white.length, 1);
      assert(white[0].data().image_exists);
      const before = { default_unlock_coat: breed.data().default_unlock_coat, default_unlock_coat_name: breed.data().default_unlock_coat_name };
      const after = { default_unlock_coat: 407, default_unlock_coat_name: 'White' };
      if (process.argv.includes('--apply')) {
        fs.writeFileSync(`reports/poodle-default-white-backup-${Date.now()}.json`, JSON.stringify({ before, after }, null, 2));
        tx.update(breed.ref, after);
      }
      return { before, after };
    });
    if (process.argv.includes('--apply')) {
      const saved = (await db.doc('breeds/poodle').get()).data();
      assert.equal(saved.default_unlock_coat, 407);
      assert.equal(saved.default_unlock_coat_name, 'White');
    }
    console.log(JSON.stringify({ applied: process.argv.includes('--apply'), ...result }));
  } finally { await db.terminate(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
