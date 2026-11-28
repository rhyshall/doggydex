const assert = require('node:assert/strict');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith('demo-')) throw Error('This test only runs against a demo Firestore emulator.');
const handlers = require('../functions/index.js');
const admin = require('../functions/node_modules/firebase-admin');
const { initializeApp, deleteApp } = require('firebase/app');
const { initializeFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, getDocs, collection, terminate } = require('firebase/firestore');
const { config, levelForXP } = require('../lib/trainer-path-rules');
const db = admin.firestore(), uid = 'trainer-test', ctx = { auth: { uid, token: { auth_time: Date.now() / 1000 } } };
async function main() {
  for (const id of [uid, 'loyalty-exclusions', 'legacy-unplaced', 'legendary-test']) {
    await db.doc(`ageEligibility/${id}`).set({ version: 1, eligible: true, audience: 'adult' });
  }
  // Synthetic image-ready fixtures isolate transactional behavior from unfinished artwork.
  const coats = require('../data/dog-breeds.json').breeds.flatMap(b => b.coats).map(c => ({ ...c, image_exists: true }));
  coats.push({ breed_id: 'golden_retriever', coat_id: 999999, coat_name: 'golden_retriever__firestore_default', color_name: 'Test default', image_exists: true });
  for (let start = 0; start < coats.length; start += 400) { const batch = db.batch(); coats.slice(start, start + 400).forEach(c => batch.set(db.collection('coats').doc(c.coat_name), c)); await batch.commit(); }
  const breedBatch = db.batch();
  for (const [id, b] of Object.entries(config.breeds)) breedBatch.set(db.doc(`breeds/${id}`), { breed_id: id, class: id === 'basenji' ? 'companion' : b.class, default_unlock_coat: id === 'golden_retriever' ? 999999 : b.defaultCoatId });
  await breedBatch.commit();
  const { encodeTrainerPaths } = require('../lib/trainer-path-config');
  const livePaths = structuredClone(encodeTrainerPaths(config));
  const liveTiers = livePaths.companion.tiers;
  const movedLater = liveTiers[1].entries[0], movedEarlier = liveTiers[2].entries[0];
  [liveTiers[1].entries[0], liveTiers[2].entries[0]] = [movedEarlier, movedLater];
  const pathBatch = db.batch();
  Object.entries(livePaths).forEach(([id, value]) => pathBatch.set(db.doc(`trainerPaths/${id}`), value));
  await pathBatch.commit();
  const user = db.doc(`users/${uid}`);
  await user.set({ username: 'Trainer', totalXP: 0, firstDiscovery: null, onboarding: { firstDiscoveryVersion: 3 } });
  const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT, apiKey: 'fake' });
  const client = initializeFirestore(app, { experimentalForceLongPolling: true });
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(client, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  async function denied(promise) { await assert.rejects(promise, e => e.code === 'permission-denied'); }
  assert.equal((await getDocs(collection(client, 'trainerPaths'))).size, 4);
  await denied(setDoc(doc(client, 'trainerPaths', 'companion'), { tiers: [] }, { merge: true }));
  await denied(setDoc(doc(client, 'users', uid), { leaderboardEligible: true }, { merge: true }));
  await denied(setDoc(doc(client, 'users', uid), { totalXP: 999999 }, { merge: true }));
  await denied(setDoc(doc(client, 'users', uid), { onboarding: { firstDiscoveryVersion: 0 } }, { merge: true }));
  await denied(setDoc(doc(client, 'users', uid, 'breedProgress', 'beagle'), { discovered: true }));
  await denied(setDoc(doc(client, 'leaderboardRecords', uid), { highScore: 999 }));
  await denied(getDocs(collection(client, 'leaderboardRecords')));
  await denied(getDocs(collection(client, 'users')));
  await setDoc(doc(client, 'users', uid), { quizTutorialCompleted: true }, { merge: true });
  let profile;
  async function act(type, extra = {}) {
    profile = (await user.get()).data(); const action = { type, revision: profile.trainerPathState?.revision, ...extra };
    await handlers.trainerPathAction.run(action, ctx);
    await handlers.trainerPathAction.run(action, ctx);
    profile = (await user.get()).data();
    return profile;
  }
  await act('prepare'); await act('confirm', { breedId: 'golden_retriever' }); await act('continue');
  assert.deepEqual((await user.collection('breedProgress').doc('golden_retriever').get()).data().unlockedCoats, ['golden_retriever__firestore_default'], 'Server must grant the Firestore choice even when bundled configuration differs');
  console.log('PASS: rules and starter replay');
  for (let i = 0; i < 6; i++) {
    const selected = profile.trainerPathState.selections.map(s => s.breedId);
    const slot = profile.trainerPathState.offer.breedIds.findIndex(id => !selected.includes(id));
    if (i === 0) {
      const revision = profile.trainerPathState.revision;
      await Promise.all([0, 1].map(slot => handlers.trainerPathAction.run({ type: 'pick', revision, slot }, ctx)));
      profile = (await user.get()).data();
      assert.equal(profile.trainerPathState.selections.length, 1, 'Two devices cannot choose twice');
    } else await act('pick', { slot });
    await act('continue');
    if (i === 2) assert(profile.trainerPathState.offer.breedIds.includes('basenji'), 'Future offers must use the Firestore class instead of the bundled class');
  }
  await act('finish');
  console.log('PASS: six persisted opening picks');
  assert.equal((await user.collection('breedProgress').get()).size, 7);
  const firstSession = await handlers.startTrainerQuiz.run({}, ctx); assert.equal(firstSession.eligible, false);
  await assert.rejects(handlers.startTrainerQuiz.run({ uid: 'other-account' }, ctx));
  await assert.rejects(handlers.finishTrainerQuiz.run({ sessionId: firstSession.id, uid, expectedCorrectCount: 1 }, ctx), /Waiting for every quiz answer/);
  const answer = { sessionId: firstSession.id, answerId: 'answer-1', breedId: 'golden_retriever', answeredCoatId: 'golden_retriever__firestore_default', correctStreak: 1, isFirstAttempt: true };
  await handlers.trainerCorrectAnswer.run(answer, ctx);
  await handlers.trainerCorrectAnswer.run(answer, ctx);
  await assert.rejects(handlers.trainerCorrectAnswer.run({ ...answer, uid: 'other-account' }, ctx), /Account changed/);
  assert.equal((await user.get()).data().totalXP, 20, 'Starter bonus is committed once on duplicate delivery');
  await denied(setDoc(doc(client, 'users', uid), { firstDiscovery: { breedId: 'beagle' } }, { merge: true }));
  await user.update({ totalXP: 205 });
  const loyalty = await handlers.trainerCorrectAnswer.run({ ...answer, answerId: 'loyalty-level' }, ctx);
  assert.equal(loyalty.starterBonusXP, 10);
  assert.equal(loyalty.xpAwarded, 20);
  assert.equal(loyalty.level, 2);
  assert.equal(loyalty.didLevelUp, true);
  await Promise.all([1, 2].map(() => handlers.trainerCorrectAnswer.run({ ...answer, answerId: 'loyalty-concurrent' }, ctx)));
  assert.equal((await user.get()).data().totalXP, 245, 'Concurrent retries award only one starter bonus');
  const alternateCoat = coats.find(c => c.breed_id === answer.breedId && c.coat_name !== answer.answeredCoatId).coat_name;
  const alternate = await handlers.trainerCorrectAnswer.run({ ...answer, answerId: 'loyalty-coat', answeredCoatId: alternateCoat }, ctx);
  assert.equal(alternate.starterBonusXP, 10);
  assert.equal(alternate.xpAwarded, 35, 'Starter bonus stacks with coat discovery');
  await assert.rejects(handlers.trainerCorrectAnswer.run({ ...answer, answerId: 'bad', breedId: 'beagle', answeredCoatId: 'beagle__black_tan_white' }, ctx));
  const otherUid = 'loyalty-exclusions', otherRef = db.doc(`users/${otherUid}`), otherCtx = { auth: { uid: otherUid } };
  await otherRef.set({ totalXP: 0, firstDiscovery: { breedId: 'golden_retriever', isFirstDog: true }, selectedTrainerPath: 'companion', trainerPathState: { version: 3, stage: 'complete', processedTiers: [1] } });
  const beagleCoat = coats.find(c => c.breed_id === 'beagle').coat_name;
  await otherRef.collection('breedProgress').doc('beagle').set({ discovered: true, unlockedCoats: [beagleCoat] });
  const otherSession = await handlers.startTrainerQuiz.run({}, otherCtx);
  const otherAnswer = { sessionId: otherSession.id, answerId: 'other-starter', breedId: 'beagle', answeredCoatId: beagleCoat, correctStreak: 1 };
  const nonStarter = await handlers.trainerCorrectAnswer.run(otherAnswer, otherCtx);
  assert.equal(nonStarter.starterBonusXP, 0);
  assert.equal(nonStarter.xpAwarded, 10, 'Another owned starter earns only normal answer XP');
  await otherRef.update({ firstDiscovery: admin.firestore.FieldValue.delete() });
  const missingStarter = await handlers.trainerCorrectAnswer.run({ ...otherAnswer, answerId: 'no-original' }, otherCtx);
  assert.equal(missingStarter.starterBonusXP, 0, 'Missing original starter never inferred from owned breeds');
  console.log('PASS: starter bonus level-ups, all coats, concurrent replay, Wildcard exclusion and missing-starter fallback.');
  // Admin fixture simulates an earned XP jump; client writes were denied above.
  const xp40 = Array.from({ length: 39 }, (_, i) => require('../lib/progression-rules').xpRequiredForLevel(i + 1)).reduce((a,b) => a+b,0);
  assert.equal(levelForXP(xp40), 40); await user.update({ totalXP: xp40 });
  for (let tier = 2; tier <= 10; tier++) {
    await act('sync'); assert.equal(profile.trainerPathState.pending.tier, tier);
    if (tier === 2) {
      assert(profile.trainerPathState.pending.breedIds.includes(movedEarlier), 'Server uses Firestore tier placement');
      assert(!profile.trainerPathState.pending.breedIds.includes(movedLater), 'Bundled placement does not override Firestore');
      const owned = new Set((await user.collection('breedProgress').get()).docs.filter(d => d.data().discovered).map(d => d.id));
      const candidate = profile.trainerPathState.pending.breedIds.find(id => !owned.has(id)
        && coats.some(c => c.breed_id === id && c.coat_id !== config.breeds[id].defaultCoatId));
      assert(candidate, 'Tier unlock must leave undiscovered dogs available');
      const candidateRef = user.collection('breedProgress').doc(candidate);
      assert.equal((await candidateRef.get()).exists, false, 'Unlocking a tier must not write breed progress');
      const coatId = coats.find(c => c.breed_id === candidate && c.coat_id !== config.breeds[candidate].defaultCoatId).coat_name;
      const discoveryAnswer = { ...answer, breedId: candidate, answeredCoatId: coatId, answerId: 'discoverable-first-answer', isFirstAttempt: true };
      const discovered = await handlers.trainerCorrectAnswer.run(discoveryAnswer, ctx);
      assert.equal(discovered.isNewBreed, true);
      assert.deepEqual(discovered.newlyUnlockedCoats, [coatId], 'First discovery awards the identified non-default coat');
      const savedDiscovery = (await candidateRef.get()).data();
      assert.equal(savedDiscovery.discovered, true);
      assert.deepEqual(savedDiscovery.unlockedCoats, [coatId]);
      assert((await user.get()).data().ownedCoatIds.includes(coatId), 'Player collection includes the identified coat');
      await handlers.trainerCorrectAnswer.run(discoveryAnswer, ctx);
      assert.deepEqual((await candidateRef.get()).data(), savedDiscovery, 'Repeated answer cannot duplicate a discovery');
    }
    assert.equal(profile.trainerPathState.pending.phase, 'tier');
    if (tier === 4) {
      // Opening picks do not necessarily complete Tier 1. Supply its remaining
      // discoveries to verify that completion alone does not graduate at Tier 4.
      for (const id of liveTiers.slice(0, 4).flatMap(t => t.entries).filter(id => config.breeds[id])) {
        const ref = user.collection('breedProgress').doc(id);
        if (!(await ref.get()).exists) await ref.set({ discovered: true, unlockedCoats: ['fixture'], completed: false });
      }
    }
    const before = (await user.collection('breedProgress').get()).docs.map(d => [d.id, d.data()]);
    await act('ack-tier');
    if (tier === 3 && profile.trainerPathState.pending?.phase === 'exploration') await act('ack-exploration');
    if (tier === 4) {
      assert.equal(profile.leaderboardEligible, true);
      assert.equal(profile.trainerPathState.pending.phase, 'leaderboard');
      await act('ack-leaderboard');
      assert.equal(profile.trainerPathState.pending, null, 'Tier 4 finishes without graduation, even with all early discoveries');
      assert.equal(liveTiers[3].entries.length, 8);
      for (const id of liveTiers[3].entries) assert(before.find(([breedId, record]) => breedId === id && record.discovered), `Tier 4 retains ${id}`);
      assert.deepEqual((await user.collection('breedProgress').get()).docs.map(d => [d.id, d.data()]), before, 'Continue preserves all eight breeds and their coats');
    }
    if (tier === 5) {
      assert.equal(profile.trainerPathState.pending.id, 'graduation');
      assert.equal(profile.trainerPathState.pending.tier, undefined, 'Tier fields must not leak into graduation');
      const wildcard = structuredClone(profile.trainerPathState.pending.resumePending);
      assert.equal(wildcard.phase, 'wildcard');
      assert.equal(wildcard.tier, 5);
      await act('ack-graduation');
      assert.deepEqual(profile.trainerPathState.pending, wildcard, 'Graduation resumes the same Tier 5 Wildcard');
      assert.equal(profile.trainerPathState.graduation.status, 'celebrated');
    }
    if (tier >= 5) { await act('wildcard-pick', { slot: 0 }); assert.equal(profile.leaderboardEligible, true); await act('ack-wildcard'); }
    if (profile.trainerPathState.pending?.phase === 'exploration') await act('ack-exploration');
    console.log(`PASS: tier ${tier}`);
  }
  const oldRun = await handlers.finishTrainerQuiz.run({ sessionId: firstSession.id }, ctx);
  assert.equal(oldRun.eligible, false); assert.equal((await db.doc(`leaderboardRecords/${uid}`).get()).exists, false);
  assert.equal(oldRun.personalHighScore, (await db.doc(`users/${uid}`).get()).data().personalHighScore);
  const newRun = await handlers.startTrainerQuiz.run({}, ctx); assert(newRun.eligible);
  await handlers.trainerCorrectAnswer.run({ ...answer, sessionId: newRun.id }, ctx);
  await assert.rejects(handlers.finishTrainerQuiz.run({ sessionId: newRun.id, uid: 'other-account' }, ctx), /Account changed/);
  const results = await Promise.all([handlers.finishTrainerQuiz.run({ sessionId: newRun.id, uid, expectedCorrectCount: 1 }, ctx), handlers.finishTrainerQuiz.run({ sessionId: newRun.id, uid, expectedCorrectCount: 1 }, ctx)]);
  assert.equal(results[0].highScore, 1); assert.deepEqual(results[0], results[1]);
  assert.equal((await getDoc(doc(client, 'leaderboardRecords', uid))).data().highScore, 1);
  await denied(setDoc(doc(client, 'users', uid), { competitiveRecords: { highScore: 999 } }, { merge: true }));
  await denied(setDoc(doc(client, 'users', uid), { personalHighScore: 999 }, { merge: true }));
  await denied(setDoc(doc(client, 'users', uid), { preservedQuizBreedIds: ['basenji'] }, { merge: true }));
  const legacyRef = db.doc('users/legacy-unplaced');
  await legacyRef.set({ username: 'Legacy', totalXP: xp40, onboarding: { firstDiscoveryVersion: 1 } });
  await db.doc('trainerMigrationBaselines/legacy-unplaced').set({ totalXP: xp40 });
  const mastery = { discovered: true, unlockedCoats: ['old-coat'], completed: true, timesCorrect: 71 };
  await legacyRef.collection('breedProgress').doc('basenji').set(mastery);
  await handlers.trainerPathAction.run({ type: 'migrate' }, { auth: { uid: 'legacy-unplaced' } });
  for (const id of ['basenji', 'great_swiss_mountain_dog', 'irish_terrier', 'pekingese', 'shiba_inu']) assert((await legacyRef.get()).data().preservedQuizBreedIds.includes(id));
  assert.deepEqual((await legacyRef.collection('breedProgress').doc('basenji').get()).data(), mastery);
  console.log('PASS: unplaced legacy quiz eligibility, coats and mastery preserved; client access forgery denied.');
  const legendaryUser = db.doc('users/legendary-test');
  const legendaryContext = { auth: { uid: 'legendary-test' } };
  await legendaryUser.set({ selectedTrainerPath: 'companion', totalXP: 0, onboarding: { firstDiscoveryVersion: 3 }, trainerPathState: { version: 3, progressionRevision: 2, revision: 0, stage: 'complete', processedTiers: Array.from({ length: 16 }, (_, i) => i + 1), selections: [], pending: null } });
  const legendIds = config.legendaryTier.slots.map(s => s.breedId);
  const seed = db.batch();
  for (const id of Object.keys(config.breeds).filter(id => !legendIds.includes(id) && id !== 'golden_retriever')) seed.set(legendaryUser.collection('breedProgress').doc(id), { discovered: true, unlockedCoats: ['fixture'], completed: false });
  await seed.commit();
  await handlers.trainerPathAction.run({ type: 'sync', revision: 0 }, legendaryContext);
  const graduate = (await legendaryUser.get()).data();
  assert.equal(graduate.trainerPathState.pending, null, 'Existing Tier 5 players are reconciled without a retroactive celebration');
  const graduationAction = { type: 'ack-graduation', revision: graduate.trainerPathState.revision };
  await Promise.all([0, 1].map(() => handlers.trainerPathAction.run(graduationAction, legendaryContext)));
  const graduated = (await legendaryUser.get()).data();
  assert.equal(graduated.trainerPathState.graduation.status, 'celebrated');
  assert.equal(graduated.trainerPathState.completedEvents.filter(event => event === 'graduation').length, 1);
  assert.equal(graduated.totalXP, 0);
  assert.equal(graduated.selectedTrainerPath, 'companion');
  assert.deepEqual((await legendaryUser.collection('breedProgress').doc('pug').get()).data().unlockedCoats, ['fixture']);
  console.log('PASS: existing-player graduation, persistent badge status, concurrent acknowledgment, retained XP and coats.');
  for (const id of legendIds) assert.equal((await legendaryUser.collection('breedProgress').doc(id).get()).exists, false, 'Class completion never grants legendary ownership');
  await legendaryUser.update({ preservedQuizBreedIds: ['golden_retriever'] });
  const legendarySession = await handlers.startTrainerQuiz.run({}, legendaryContext);
  const lastAnswer = { ...answer, sessionId: legendarySession.id, answerId: 'final-class-breed' };
  const reward = await handlers.trainerCorrectAnswer.run(lastAnswer, legendaryContext);
  assert.deepEqual(reward.legendaryBreedIds, []);
  assert.equal(reward.classCompleted, true);
  let availableProfile = (await legendaryUser.get()).data();
  assert(legendIds.every(id => availableProfile.trainerPathState.legendaryAvailableBreedIds.includes(id)));
  for (const id of legendIds) assert.equal((await legendaryUser.collection('breedProgress').doc(id).get()).exists, false);
  const pendingClasses = availableProfile.trainerPathState.pendingClassCompletions;
  assert.deepEqual([...new Set(pendingClasses)], pendingClasses, 'One celebration per class, including shared legends');
  await handlers.trainerCorrectAnswer.run(lastAnswer, legendaryContext);
  await Promise.all([0, 1].map(() => handlers.trainerPathAction.run({ type: 'sync', revision: availableProfile.trainerPathState.revision }, legendaryContext)));
  assert.deepEqual((await legendaryUser.get()).data().trainerPathState.pendingClassCompletions, pendingClasses);
  for (const trainerClass of pendingClasses) {
    await Promise.all([0, 1].map(() => handlers.trainerPathAction.run({ type: 'ack-class-completion', trainerClass }, legendaryContext)));
  }
  assert.deepEqual((await legendaryUser.get()).data().trainerPathState.pendingClassCompletions, []);
  for (const id of legendIds) {
    const answeredCoatId = coats.find(c => c.breed_id === id).coat_name;
    const action = { ...lastAnswer, breedId: id, answeredCoatId, answerId: 'legend-' + id };
    const missed = await handlers.trainerCorrectAnswer.run({ ...action, answerId: 'retry-' + id, isFirstAttempt: false }, legendaryContext);
    assert.equal(missed.isNewBreed, false);
    assert.deepEqual(missed.legendaryBreedIds, []);
    const discovered = await handlers.trainerCorrectAnswer.run(action, legendaryContext);
    assert.deepEqual(discovered.legendaryBreedIds, [id]);
    assert.equal(discovered.classCompleted, false);
    const progress = (await legendaryUser.collection('breedProgress').doc(id).get()).data();
    assert(progress.discovered);
    assert.deepEqual(progress.unlockedCoats, [answeredCoatId]);
    assert((await legendaryUser.get()).data().ownedBreedIds.includes(id));
    assert.equal((await handlers.trainerCorrectAnswer.run(action, legendaryContext)).duplicate, true);
    assert.deepEqual((await handlers.trainerCorrectAnswer.run({ ...action, answerId: 'repeat-' + id }, legendaryContext)).legendaryBreedIds, []);
  }
  await handlers.trainerPathAction.run({ type: 'sync', revision: 0 }, legendaryContext);
  assert.deepEqual((await legendaryUser.get()).data().trainerPathState.pendingClassCompletions, []);
  console.log('PASS: class completion availability without ownership, durable class acknowledgements, correct-only legendary discovery, replay and concurrent sync.');
  await terminate(client); await deleteApp(app);
  console.log('PASS: real Firestore transactions, two-device races, numeric/default coat ownership, pre/post-gate sessions, idempotent scores, security-rule denial tests.');
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => { await db.terminate(); process.exit(process.exitCode || 0); });
