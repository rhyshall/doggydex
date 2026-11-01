/* global __dirname */
// Dry run by default; --write backs up and removes only the obsolete tier field.
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const root = path.resolve(__dirname, '..');
initializeApp({ credential: cert(JSON.parse(fs.readFileSync(
  process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(root, 'temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json'), 'utf8',
))) });
const db = getFirestore();
const levels = new Set(require('../data/breed-unlock-levels.json'));

async function run() {
  const snapshot = await db.collection('breeds').get();
  const legacy = snapshot.docs.filter((doc) => Object.hasOwn(doc.data(), 'tier'));
  const ranks = {};
  for (const doc of snapshot.docs) {
    const data = doc.data();
    if (!levels.has(data.progress_rank)) throw new Error(`Invalid unlock level: ${doc.id}`);
    if (data.breed_id !== doc.id) throw new Error(`Breed ID mismatch: ${doc.id}`);
    ranks[doc.id] = data.progress_rank;
  }
  console.log(JSON.stringify({ breeds: snapshot.size, legacyFields: legacy.length, validUnlockRanks: Object.keys(ranks).length }));
  if (!process.argv.includes('--write')) return;
  if (legacy.length > 450) throw new Error('Too many changes for one atomic batch.');
  const backup = path.join(root, `temp/legacy-breed-tiers-${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(legacy.map((doc) => ({ path: doc.ref.path, tier: doc.data().tier })), null, 2), { flag: 'wx' });
  if (legacy.length) {
    const batch = db.batch();
    legacy.forEach((doc) => batch.update(doc.ref, { tier: FieldValue.delete() }, { lastUpdateTime: doc.updateTime }));
    await batch.commit();
  }
  const verified = await db.collection('breeds').get();
  if (verified.size !== snapshot.size || verified.docs.some((doc) => Object.hasOwn(doc.data(), 'tier') || doc.data().progress_rank !== ranks[doc.id])) {
    throw new Error('Live verification failed.');
  }
  fs.writeFileSync(path.join(root, 'data/breed-progress-ranks.json'), `${JSON.stringify(ranks, null, 2)}\n`);
  const rows = verified.docs.map((doc) => ({ id: doc.id, name: doc.data().breed_name, level: doc.data().progress_rank }));
  fs.writeFileSync(path.join(root, 'temp/current-breed-ranks.json'), JSON.stringify(rows, null, 2));
  console.log(`Verified: no legacy fields; all ${verified.size} unlock levels unchanged. Backup: ${backup}`);
}

run().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => db.terminate());
