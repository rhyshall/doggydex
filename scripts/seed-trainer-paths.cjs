// One-time migration: create absent documents, never overwrite existing live paths.
const fs = require('node:fs');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { encodeTrainerPaths, decodeTrainerPaths } = require('../lib/trainer-path-config');
const { config } = require('../lib/trainer-path-rules');
initializeApp({ credential: cert(require('../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json')) });
const db = getFirestore();
async function main() {
  const documents = encodeTrainerPaths(config);
  const apply = process.argv.includes('--apply');
  const report = await db.runTransaction(async tx => {
    const existing = await tx.get(db.collection('trainerPaths'));
    const breedSnapshot = await tx.get(db.collection('breeds'));
    const current = Object.fromEntries(existing.docs.map(d => [d.id, d.data()]));
    const breeds = Object.fromEntries(breedSnapshot.docs.map(d => [d.data().breed_id || d.id, d.data()]));
    const merged = { ...documents, ...current };
    decodeTrainerPaths(merged, breeds);
    const created = Object.keys(documents).filter(id => !current[id]);
    if (apply) for (const id of created) tx.create(db.doc(`trainerPaths/${id}`), documents[id]);
    return { applied: apply, created, preserved: Object.keys(current), checkedAt: new Date().toISOString() };
  });
  fs.writeFileSync('reports/trainer-path-firestore-migration.json', JSON.stringify(report, null, 2) + '\n');
  console.log(report);
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.terminate());
