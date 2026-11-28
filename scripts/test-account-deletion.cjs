const assert = require('node:assert/strict');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith('demo-')) throw Error('Demo emulators required');
const handlers = require('../functions/index');
const admin = require('../functions/node_modules/firebase-admin');
const { createAccountDeletion } = require('../functions/account-deletion');
const { initializeApp, deleteApp } = require('firebase/app');
const { initializeFirestore, connectFirestoreEmulator, getDoc, setDoc, doc, deleteDoc, terminate } = require('firebase/firestore');
const db = admin.firestore(), auth = admin.auth(), uid = 'deletion-test';
const stamp = () => admin.firestore.FieldValue.serverTimestamp();
async function main() {
  const context = { auth: { uid, token: { auth_time: Date.now() / 1000 } } };
  await auth.createUser({ uid }); await auth.createUser({ uid: 'untouched-user' });
  const batch = db.batch();
  for (const id of [uid, 'untouched-user']) {
    for (const collection of ['users', 'userProgress', 'leaderboardRecords', 'trainerMigrationBaselines', 'ageEligibility', 'advertisingEligibility', 'advertisingChoices']) batch.set(db.doc(`${collection}/${id}`), { marker: id });
    batch.set(db.doc(`users/${id}/breedProgress/azawakh`), { discovered: true });
    batch.set(db.doc(`users/${id}/quizSessions/session/answers/answer`), { score: 1 });
    batch.set(db.doc(`usernames/${id}`), { uid: id });
    batch.set(db.doc(`user_breed_badges/${id}`), { user_id: id });
  }
  batch.set(db.doc('usernames/old-username'), { uid });
  for (let i = 0; i < 205; i++) batch.set(db.doc(`user_coats/coat-${i}`), { user_id: uid });
  await batch.commit();
  const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT, apiKey: 'fake' });
  const client = initializeFirestore(app, { experimentalForceLongPolling: true });
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(client, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  const denied = promise => assert.rejects(promise, e => e.code === 'permission-denied');
  await denied(setDoc(doc(client, 'accountDeletionJobs', uid), { status: 'complete' }));
  await denied(getDoc(doc(client, 'accountDeletionJobs', 'untouched-user')));
  await assert.rejects(handlers.deleteTrainerData.run({}, {}), e => e.code === 'unauthenticated');
  await assert.rejects(handlers.deleteTrainerData.run({}, { auth: { uid, token: { auth_time: 1 } } }), e => e.code === 'failed-precondition');
  assert.equal((await db.doc(`accountDeletionJobs/${uid}`).get()).exists, false);
  const requested = await handlers.deleteTrainerData.run({ uid: 'untouched-user' }, context);
  assert(requested.accepted);
  assert.equal((await db.doc('accountDeletionJobs/untouched-user').get()).exists, false, 'Client cannot choose a victim UID');
  const beforeRetry = (await db.doc(`accountDeletionJobs/${uid}`).get()).data();
  await handlers.deleteTrainerData.run({}, context);
  assert.deepEqual((await db.doc(`accountDeletionJobs/${uid}`).get()).data(), beforeRetry);
  assert.equal((await getDoc(doc(client, 'accountDeletionJobs', uid))).data().status, 'pending');
  await denied(setDoc(doc(client, 'users', uid), { username: 'recreated' }));
  await denied(setDoc(doc(client, 'users', uid, 'breedProgress', 'azawakh'), { discovered: true }));
  await denied(setDoc(doc(client, 'user_coats', 'new'), { user_id: uid }));
  await denied(deleteDoc(doc(client, 'accountDeletionJobs', uid)));
  let failFiles = true, failAuth = true, clock = Date.now();
  const deletion = createAccountDeletion({ db, stamp, now: () => clock,
    deleteFiles: async () => { if (failFiles) throw Object.assign(Error('temporary'), { code: 'storage/unavailable' }); },
    auth: { deleteUser: async id => { if (failAuth) throw Object.assign(Error('temporary'), { code: 'auth/internal-error' }); await auth.deleteUser(id); } },
  });
  await assert.rejects(deletion.process(uid));
  assert.equal((await db.doc(`accountDeletionJobs/${uid}`).get()).data().status, 'retry');
  assert((await db.doc(`users/${uid}`).get()).exists);
  failFiles = false;
  await assert.rejects(deletion.process(uid));
  assert.equal((await auth.getUser(uid)).uid, uid, 'Auth remains until data cleanup succeeds');
  assert.equal((await db.doc(`users/${uid}/quizSessions/session/answers/answer`).get()).exists, false);
  assert.equal((await db.doc(`ageEligibility/${uid}`).get()).exists, false, 'Age verification is removed with the account');
  for (const collection of ['userProgress', 'leaderboardRecords', 'trainerMigrationBaselines', 'advertisingEligibility', 'advertisingChoices', 'user_breed_badges']) {
    assert.equal((await db.doc(`${collection}/${uid}`).get()).exists, false, `${collection} is removed`);
    assert.equal((await db.doc(`${collection}/untouched-user`).get()).exists, true, `${collection} belonging to another account is preserved`);
  }
  assert.equal((await db.collection('user_coats').where('user_id', '==', uid).get()).size, 0);
  assert.equal((await db.collection('usernames').where('uid', '==', uid).get()).size, 0);
  await assert.rejects(db.runTransaction(tx => deletion.assertActive(tx, uid)), /deletion is in progress/);
  await assert.rejects(handlers.startTrainerQuiz.run({}, context), e => e.code === 'failed-precondition');
  failAuth = false;
  // Simulate Auth succeeding but its response/last job update being lost.
  await auth.deleteUser(uid);
  await deletion.recover();
  assert.equal((await db.doc(`accountDeletionJobs/${uid}`).get()).data().status, 'complete');
  await assert.rejects(auth.getUser(uid), e => e.code === 'auth/user-not-found');
  await deletion.process(uid);
  assert((await db.doc('users/untouched-user').get()).exists);
  assert.equal((await auth.getUser('untouched-user')).uid, 'untouched-user');
  await denied(setDoc(doc(client, 'users', uid), { username: 'stale-token' }));
  clock = (await db.doc(`accountDeletionJobs/${uid}`).get()).data().completedAt.toMillis() + 86400001;
  await deletion.recover();
  assert.equal((await db.doc(`accountDeletionJobs/${uid}`).get()).exists, false, 'Minimal tombstone expires after stale tokens');
  await deletion.request('interrupted-worker');
  await db.doc('accountDeletionJobs/interrupted-worker').update({ status: 'processing', leaseUntil: clock + 600000 });
  await assert.rejects(deletion.process('interrupted-worker'), /already running/);
  clock += 600001;
  await deletion.recover();
  assert.equal((await db.doc('accountDeletionJobs/interrupted-worker').get()).data().status, 'complete', 'Expired worker leases are recovered');
  await terminate(client); await deleteApp(app);
  console.log('PASS: recent-auth ownership, durable requests, paginated cleanup, nested orphan answers, retries, Auth-last deletion, missing Auth replay, stale writes denied, other accounts preserved and tombstone expiry.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { await db.terminate(); process.exit(process.exitCode || 0); });
