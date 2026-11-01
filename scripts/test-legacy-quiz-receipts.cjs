const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const firebase = require('firebase/app');
const firestore = require('firebase/firestore');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith('demo-')) throw Error('Demo Firestore emulator required.');

async function run() {
  const app = firebase.initializeApp({ projectId: process.env.GCLOUD_PROJECT, apiKey: 'fake' }, 'legacy-receipts');
  const db = firestore.initializeFirestore(app, { experimentalForceLongPolling: true });
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const uid = 'legacy-receipt-test';
  firestore.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  const ref = firestore.doc(db, 'users', uid);
  await firestore.setDoc(ref, { username: 'Legacy', totalXP: 0, onboarding: { firstDiscoveryVersion: 2 } });
  const { code } = babel.transformSync(fs.readFileSync('lib/progression-store.js', 'utf8'), {
    configFile: false, babelrc: false, plugins: [() => ({ visitor: {
      ImportDeclaration(path) { path.remove(); },
      ExportNamedDeclaration(path) { if (path.node.declaration) path.replaceWith(path.node.declaration); else path.remove(); },
    } })],
  });
  const bindings = { ...firestore, db, ...require('../lib/progression-rules'),
    breedProgressRanks: require('../data/breed-progress-ranks.json'), getPersonalizedRanks: () => ({}), currentTrainerQuiz: () => null,
  };
  const context = new Function(...Object.keys(bindings), code + '\nreturn { recordCorrectAnswer, awardDailyQuizCompletion };')(...Object.values(bindings));
  const answer = { uid, breedId: 'beagle', breedName: 'Beagle', availableCoatIds: ['coat1', 'coat2'], answeredCoatId: 'coat1', answerId: 'persistent-answer', correctStreak: 1, trainerSession: null };
  const first = await context.recordCorrectAnswer(answer);
  const xp = (await firestore.getDoc(ref)).data().totalXP;
  assert.equal(xp, first.xpAwarded);
  // Simulate evicting the old bounded 100-answer window.
  await firestore.updateDoc(ref, { recentQuizAnswerIds: [] });
  const repeated = await context.recordCorrectAnswer(answer);
  assert.equal(repeated.duplicate, true);
  assert.equal(repeated.totalXP, first.totalXP);
  assert.equal((await firestore.getDoc(ref)).data().totalXP, xp);
  await Promise.all([context.recordCorrectAnswer({ ...answer, answerId: 'race' }), context.recordCorrectAnswer({ ...answer, answerId: 'race' })]);
  assert.equal((await firestore.getDoc(ref)).data().totalXP, xp + 10, 'Concurrent replay awards once');
  const daily1 = await context.awardDailyQuizCompletion(uid, new Date('2026-10-24T12:00:00'), null, undefined, 'finish1');
  assert.equal(daily1.awarded, true);
  assert.equal((await context.awardDailyQuizCompletion(uid, new Date('2026-10-24T12:00:00'), null, undefined, 'finish2')).awarded, false);
  await context.awardDailyQuizCompletion(uid, new Date('2026-10-25T12:00:00'), null, undefined, 'finish3');
  const beforeRetry = (await firestore.getDoc(ref)).data().totalXP;
  await context.awardDailyQuizCompletion(uid, new Date('2026-10-24T12:00:00'), null, undefined, 'finish1');
  assert.equal((await firestore.getDoc(ref)).data().totalXP, beforeRetry, 'Old-day replay cannot reaward daily XP');
  const receipt = firestore.doc(db, 'users', uid, 'quizAnswerReceipts', 'persistent-answer');
  await assert.rejects(firestore.updateDoc(receipt, { result: {} }), error => error.code === 'permission-denied');
  await assert.rejects(firestore.deleteDoc(receipt), error => error.code === 'permission-denied');
  await firestore.terminate(db); await firebase.deleteApp(app);
  console.log('PASS: legacy permanent receipts, old-answer replay, concurrent idempotency, daily replay across dates, immutable receipt rules.');
}
run().catch(error => { console.error(error); process.exit(1); });
