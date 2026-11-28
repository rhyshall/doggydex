// Repair only onboarding-only accounts with no recorded progression.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const credentials = require('../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json');
assert.equal(credentials.project_id, 'doggydex-f83a1');
admin.initializeApp({ credential: admin.credential.cert(credentials) });
const db = admin.firestore();
async function main() {
  const snapshot = await db.collection('users').get();
  const eligible = data => data.totalXP === undefined && data.level === undefined && data.onboarding
    && !data.firstDiscovery && !data.trainerPathState && !data.quizStats && !data.leaderboardEligible;
  const candidates = [];
  for (const doc of snapshot.docs.filter(d => eligible(d.data()))) {
    const legacy = await db.doc(`userProgress/${doc.id}`).get();
    const breeds = await doc.ref.collection('breedProgress').limit(1).get();
    if (!legacy.exists && breeds.empty) candidates.push(doc);
  }
  if (process.argv.includes('--apply') && candidates.length) {
    fs.writeFileSync(`reports/empty-progress-backup-${Date.now()}.json`, JSON.stringify(candidates.map(d => ({ path: d.ref.path, before: d.data() })), null, 2));
    for (const doc of candidates) await db.runTransaction(async tx => {
      const current = await tx.get(doc.ref);
      assert.deepEqual(current.data(), doc.data(), 'Profile changed during repair');
      tx.update(doc.ref, { totalXP: 0, level: 1 });
    });
    for (const doc of candidates) assert.equal((await doc.ref.get()).data().totalXP, 0);
  }
  console.log(JSON.stringify({ candidates: candidates.length, applied: process.argv.includes('--apply') }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => admin.app().delete());
