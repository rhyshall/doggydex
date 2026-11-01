// Dry run by default. Atomically publish paths/classes; never write user records.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { config } = require('../lib/trainer-path-rules');
const { encodeTrainerPaths, decodeTrainerPaths } = require('../lib/trainer-path-config');
initializeApp({ credential: applicationDefault() });
const db = getFirestore();
async function main() {
  const apply = process.argv.includes('--apply');
  const documents = encodeTrainerPaths(config);
  const report = await db.runTransaction(async tx => {
    const paths = await tx.get(db.collection('trainerPaths'));
    const snapshot = await tx.get(db.collection('breeds'));
    const breeds = Object.fromEntries(snapshot.docs.map(d => [d.data().breed_id || d.id, d.data()]));
    const changes = snapshot.docs.filter(d => d.data().class !== config.breeds[d.data().breed_id || d.id]?.class);
    for (const [id, breed] of Object.entries(breeds)) {
      assert(config.breeds[id], `Unexpected live breed ${id}`);
      breeds[id] = { ...breed, class: config.breeds[id].class };
    }
    decodeTrainerPaths(documents, breeds);
    assert.deepEqual(Object.keys(breeds).sort(), Object.keys(config.breeds).sort());
    const backupRef = db.doc('trainerPathConfigBackups/before-16-tiers');
    const backup = await tx.get(backupRef);
    const current = Object.fromEntries(paths.docs.map(d => [d.id, d.data()]));
    if (apply) {
      if (!backup.exists) tx.create(backupRef, { paths: current,
        classes: Object.fromEntries(snapshot.docs.map(d => [d.id, d.data().class])), createdAt: new Date().toISOString() });
      for (const [id, data] of Object.entries(documents)) tx.set(db.doc(`trainerPaths/${id}`), data);
      for (const doc of changes) tx.update(doc.ref, { class: breeds[doc.data().breed_id || doc.id].class });
    }
    return { applied: apply, progressionRevision: config.progressionRevision,
      unlockLevels: config.unlockLevels, classChanges: changes.map(d => ({ id: d.id, from: d.data().class, to: breeds[d.data().breed_id || d.id].class })),
      userRecordsWritten: 0, backup: backupRef.path };
  });
  fs.writeFileSync('reports/trainer-paths-16-publish.json', JSON.stringify(report, null, 2) + '\n');
  console.log(report);
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.terminate());
