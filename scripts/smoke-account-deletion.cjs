// Creates its own synthetic identity; never accepts an existing user's UID.
const assert = require('node:assert/strict');
require('dotenv').config({ quiet: true });
const { randomUUID } = require('node:crypto');
const { initializeApp: initializeAdmin, cert } = require('firebase-admin/app');
const { getAuth: getAdminAuth } = require('firebase-admin/auth');
const { getFirestore: getAdminFirestore } = require('firebase-admin/firestore');
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, signInWithCustomToken } = require('firebase/auth');
const { getFunctions, httpsCallable } = require('firebase/functions');
if (!process.argv.includes('--live-smoke')) throw Error('Explicit --live-smoke required');
const projectId = 'doggydex-f83a1';
initializeAdmin({ credential: cert(require('../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json')) });
const adminAuth = getAdminAuth(), db = getAdminFirestore();
const uid = `deletion-smoke-${randomUUID()}`;
let app;
async function main() {
  const response = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/deleteTrainerData`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: {} }),
  });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.status, 'UNAUTHENTICATED');
  console.log('PASS: unauthenticated deletion denied.');
  await adminAuth.createUser({ uid });
  const fixture = db.batch();
  fixture.set(db.doc(`users/${uid}`), { syntheticDeletionTest: true });
  fixture.set(db.doc(`users/${uid}/quizSessions/test/answers/test`), { syntheticDeletionTest: true });
  fixture.set(db.doc(`user_coats/${uid}`), { user_id: uid });
  fixture.set(db.doc(`usernames/${uid}`), { uid });
  const auxiliaryCollections = ['user_breed_badges', 'userProgress', 'leaderboardRecords', 'trainerMigrationBaselines', 'ageEligibility', 'advertisingEligibility', 'advertisingChoices'];
  for (const collection of auxiliaryCollections) fixture.set(db.doc(`${collection}/${uid}`), { user_id: uid, syntheticDeletionTest: true });
  await fixture.commit();
  app = initializeApp({ projectId, apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY });
  await signInWithCustomToken(getAuth(app), await adminAuth.createCustomToken(uid));
  const result = (await httpsCallable(getFunctions(app), 'deleteTrainerData')({})).data;
  assert.equal(result.accepted, true);
  console.log('PASS: synthetic deletion request durably accepted.');
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const job = (await db.doc(`accountDeletionJobs/${uid}`).get()).data();
    if (job?.status === 'complete') {
      for (const path of [`users/${uid}`, `users/${uid}/quizSessions/test/answers/test`, `user_coats/${uid}`, `usernames/${uid}`, ...auxiliaryCollections.map(c => `${c}/${uid}`)]) assert.equal((await db.doc(path).get()).exists, false, `${path} should be deleted`);
      await assert.rejects(adminAuth.getUser(uid), e => e.code === 'auth/user-not-found');
      console.log('PASS: live worker removed all synthetic fixture data and its Authentication identity.');
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  throw Error('Synthetic job still pending; inspect accountDeletionJobs before retrying the smoke test.');
}
main().catch(error => { console.error(error.code || error.message); process.exitCode = 1; })
  .finally(async () => { if (app) await deleteApp(app); await db.terminate(); });
