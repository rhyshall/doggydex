const { absentCollectionUpdate } = require('./shared/lib/quiz-exploration');
const { prependDiscoveries } = require('./shared/lib/recent-discoveries');
const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const crypto = require('node:crypto');
const { resolveDefaultCoat } = require('./shared/lib/default-coats');
const { eligibleLegendaryBreeds, legendaryAvailabilityUpdate } = require('./shared/lib/legendary-rules');
const { createTrainerPathRules } = require('./shared/lib/trainer-path-rules');
const { decodeTrainerPaths } = require('./shared/lib/trainer-path-config');
const { calculateCollectionUpdate, getStreakBonusXP, getStarterBonusXP } = require('./shared/lib/progression-rules');
const { createPersonalizedProgression } = require('./shared/lib/personalized-progression');
admin.initializeApp();
const db = admin.firestore();
const { createPublicTrainer } = require('./public-trainer');
exports.getPublicTrainer = functions.https.onCall(createPublicTrainer({ db, HttpsError: functions.https.HttpsError }));
const stamp = () => admin.firestore.FieldValue.serverTimestamp();
const { createAgeEligibility, isEligible } = require('./age-eligibility');
exports.verifyAgeEligibility = functions.https.onCall(createAgeEligibility({ db, stamp, HttpsError: functions.https.HttpsError }));
const { createRegionalAdvertising } = require('./regional-advertising');
const regionalAdvertising = createRegionalAdvertising({ db, HttpsError: functions.https.HttpsError,
  secret: () => process.env.ADVERTISING_REGION_SIGNING_SECRET,
  regionServiceUrl: () => process.env.ADVERTISING_REGION_SERVICE_URL || '',
  timestamp: value => admin.firestore.Timestamp.fromMillis(value),
});
exports.setTeenAdvertisingChoice = functions.https.onCall(regionalAdvertising.setChoice);
exports.getAdvertisingRegionChallenge = functions.runWith({ secrets: ['ADVERTISING_REGION_SIGNING_SECRET'] }).https.onCall(regionalAdvertising.challenge);
exports.getRegionalAdvertisingPermission = functions.runWith({ secrets: ['ADVERTISING_REGION_SIGNING_SECRET'] }).https.onCall(regionalAdvertising.permission);
const { createAccountDeletion } = require('./account-deletion');
const accountDeletion = createAccountDeletion({ db, auth: admin.auth(), stamp, deleteFiles: async uid => {
  // Explicitly list buckets that hold user uploads. An empty setting skips
  // Storage cleanup; shared breed photographs must never be deleted here.
  for (const bucket of (process.env.ACCOUNT_DELETION_STORAGE_BUCKETS || '').split(',').filter(Boolean)) {
    await admin.storage().bucket(bucket.trim()).deleteFiles({ prefix: `profile-images/${uid}/` });
  }
} });
async function assertActiveAccount(tx, uid) {
  try { await accountDeletion.assertActive(tx, uid); }
  catch (error) { if (error.code === 'account/deleting') fail(error.message); throw error; }
  if (!isEligible((await tx.get(db.doc(`ageEligibility/${uid}`))).data())) {
    throw new functions.https.HttpsError('permission-denied', 'Complete age verification first.');
  }
}
const fail = message => { throw new functions.https.HttpsError('failed-precondition', message); };
function uidFor(context) { if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Please sign in.'); return context.auth.uid; }
let catalogCache;
async function catalog() {
  if (catalogCache && Date.now() - catalogCache.at < 60000) return catalogCache.value;
  const [snapshot, breedSnapshot, pathSnapshot] = await Promise.all([db.collection('coats').get(), db.collection('breeds').get(), db.collection('trainerPaths').get()]);
  const result = { coats: {}, breeds: {} };
  for (const doc of snapshot.docs) { const c = doc.data(); (result.coats[c.breed_id] ||= []).push({ ...c, id: doc.id }); }
  for (const doc of breedSnapshot.docs) { const b = doc.data(); result.breeds[b.breed_id || doc.id] = b; }
  const config = decodeTrainerPaths(Object.fromEntries(pathSnapshot.docs.map(d => [d.id, d.data()])), result.breeds);
  result.rules = createTrainerPathRules(config);
  for (const id of Object.keys(config.breeds)) {
    if (!['companion', 'sleuth', 'adventurer', 'all'].includes(result.breeds[id]?.class)) fail(`Trainer class is not configured for ${id}`);
  }
  catalogCache = { at: Date.now(), value: result };
  return result;
}
function legendaryRewardAvailable(id, coats, breeds) {
  const coat = resolveDefaultCoat(id, breeds[id], coats[id] || []);
  return coat.image_exists === true;
}
function defaultCoat(id, coats, breeds) {
  let selected;
  try { selected = resolveDefaultCoat(id, breeds[id], coats[id] || []); }
  catch (error) { fail(error.message); }
  if (!selected.image_exists) fail(`Default coat unavailable for ${id}`);
  return selected;
}
function grant(tx, uid, id, previous, coats, breeds) {
  const coat = defaultCoat(id, coats, breeds);
  if (previous?.discovered || previous?.unlockedCoats?.length) return coat.id;
  const update = calculateCollectionUpdate({ previousUnlockedCoats: previous?.unlockedCoats, availableCoatIds: coats[id].map(c => c.id), answeredCoatId: coat.id });
  tx.set(db.doc(`users/${uid}/breedProgress/${id}`), { breedId: id, breedName: breeds[id].breed_name || breeds[id].breed || id, discovered: true, unlockedCoats: update.unlockedCoats, completed: update.isComplete, firstDiscoveredAt: previous?.firstDiscoveredAt || stamp(), ...(update.isComplete ? { completedAt: stamp() } : {}) }, { merge: true });
  return coat.id;
}
exports.trainerPathAction = functions.https.onCall(async (action, context) => {
  const uid = uidFor(context), ref = db.doc(`users/${uid}`);
  // Acknowledging an already-earned milestone needs no catalog or collection
  // scan. Keep the account lock and authoritative transaction for safe retries.
  if (action.type === 'ack-class-completion') {
    return db.runTransaction(async tx => {
      const user = await tx.get(ref);
      await assertActiveAccount(tx, uid);
      const profile = user.data() || {};
      if (profile.onboarding?.firstDiscoveryVersion !== 3) fail('Choose the new Trainer Paths from Settings first.');
      const state = profile.trainerPathState;
      if (!state?.pendingClassCompletions?.includes(action.trainerClass)) return { duplicate: true, profileRevision: state?.revision ?? null };
      const nextState = { ...state, revision: (state.revision || 0) + 1,
        pendingClassCompletions: state.pendingClassCompletions.filter(value => value !== action.trainerClass
          && !(action.trainerClass === 'all' && ['companion', 'sleuth', 'adventurer'].includes(value))),
      };
      tx.update(ref, { trainerPathState: nextState });
      return { ok: true, previousProfileRevision: state.revision || 0, profileRevision: nextState.revision, trainerPathState: nextState };
    });
  }
  const { coats, breeds, rules } = await catalog();
  const { config, transition, levelForXP } = rules;
  const { getPersonalizedUnlockLevel, getIndividuallyEligibleBreedIds } = createPersonalizedProgression(rules);
  return db.runTransaction(async tx => {
    // Lock the account first on every handler; a consistent read order avoids
    // lock inversion between a concurrent collection query and reward writes.
    const user = await tx.get(ref);
    await assertActiveAccount(tx, uid);
    const records = await tx.get(ref.collection('breedProgress'));
    let profile = user.data() || {};
    if (profile.onboarding?.firstDiscoveryVersion !== 3 && action.type !== 'migrate') fail('Choose the new Trainer Paths from Settings first.');
    const progress = Object.fromEntries(records.docs.map(d => [d.id, d.data()]));
    if (action.type === 'migrate') {
      if (profile.trainerPathState) return { duplicate: true };
      const baseline = await tx.get(db.doc(`trainerMigrationBaselines/${uid}`));
      if (!baseline.exists || baseline.data().totalXP !== (Number(profile.totalXP) || 0)) fail('This account needs an up-to-date migration backup. Please contact support before switching paths.');
      // Explicit opt-in; never reset collection or XP, never publish old scores.
      const archive = { firstDiscovery: profile.firstDiscovery || null, firstDiscoverySetup: profile.firstDiscoverySetup || null, trainerStyle: profile.trainerStyle || null, highScore: profile.highScore || 0, bestStreak: profile.bestStreak || 0, weeklyHighScore: profile.weeklyHighScore || 0 };
      const next = transition(profile, progress, { type: 'prepare' }, Math.random, breeds);
      const early = getIndividuallyEligibleBreedIds(profile, records.docs.map(d => ({ ...d.data(), id: d.id })));
      const preservedQuizBreedIds = Object.keys(config.breeds).filter(id => {
        const level = getPersonalizedUnlockLevel(id, profile);
        return early.includes(id) || level != null && level <= levelForXP(profile.totalXP);
      });
      tx.set(ref, { ...next.patch, preservedQuizBreedIds, leaderboardEligible: false, legacyTrainerPathArchive: archive, onboarding: { ...profile.onboarding, firstDiscoveryVersion: 3 } }, { merge: true });
      return { ok: true };
    }
    const result = transition(profile, progress, action, Math.random, breeds);
    const patch = result?.patch || {};
    const grants = [...(result?.grants || [])];
    const nextProgress = { ...progress };
    grants.forEach(id => { nextProgress[id] = { ...progress[id], discovered: true }; });
    const available = eligibleLegendaryBreeds({ ...profile, ...patch }, nextProgress, breeds, config.legendaryTier, id => legendaryRewardAvailable(id, coats, breeds));
    const availability = legendaryAvailabilityUpdate({ ...profile, ...patch }, available, config.legendaryTier);
    if (availability) patch.trainerPathState = availability;
    if (!result && !grants.length && !availability) return { duplicate: true, profileRevision: profile.trainerPathState?.revision ?? null };
    patch.ownedBreedIds = [...new Set([...(patch.ownedBreedIds || profile.ownedBreedIds || []), ...grants])];
    grants.forEach(id => grant(tx, uid, id, progress[id], coats, breeds));
    const discoveries = grants.filter(id => !progress[id]?.discovered && !progress[id]?.unlockedCoats?.length)
      .map(id => ({ breedId: id, coatId: defaultCoat(id, coats, breeds).id }));
    if (discoveries.length) patch.recentlyUnlockedCoats = prependDiscoveries(profile.recentlyUnlockedCoats, discoveries);
    if (patch.firstDiscovery) patch.firstDiscovery = { ...patch.firstDiscovery, coatId: defaultCoat(patch.firstDiscovery.breedId, coats, breeds).id, chosenAt: stamp() };
    if (patch.trainerPathState) patch.trainerPathState.selections = patch.trainerPathState.selections.map(s => ({ ...s, coatId: s.coatId || defaultCoat(s.breedId, coats, breeds).id }));
    patch.ownedCoatIds = [...new Set([...records.docs.flatMap(d => d.data().unlockedCoats || []), ...grants.map(id => defaultCoat(id, coats, breeds).id)])];
    if (patch.leaderboardEligible) patch.leaderboardEligibleAt = stamp();
    // State transitions replace maps: recursively merging pending events leaves
    // obsolete tier fields on the graduation event (and obsolete offer fields).
    tx.set(ref, patch, { mergeFields: Object.keys(patch) });
    return { ok: true, legendaryBreedIds: [] };
  });
});

exports.deleteTrainerData = functions.https.onCall(async (_, context) => {
  const uid = uidFor(context);
  const authTime = Number(context.auth.token.auth_time);
  if (!Number.isFinite(authTime) || authTime <= 0 || Date.now() / 1000 - authTime > 300 || authTime > Date.now() / 1000 + 60) fail('Please sign in again before deleting your account.');
  return accountDeletion.request(uid);
});
exports.processAccountDeletion = functions.runWith({ timeoutSeconds: 540, failurePolicy: true })
  .firestore.document('accountDeletionJobs/{uid}').onCreate((_, context) => accountDeletion.process(context.params.uid));
exports.retryAccountDeletions = functions.runWith({ timeoutSeconds: 540 })
  .pubsub.schedule('every 15 minutes').onRun(() => accountDeletion.recover());
const recordQuizAttempt = require('./quiz-answer-stats').createQuizAnswerStats({ db, stamp, assertActiveAccount });
exports.recordQuizAttempt = functions.https.onCall(async (action, context) => {
  const uid = uidFor(context);
  if (action?.uid !== uid) fail('Account changed while syncing quiz statistics.');
  const { answerId, runId, correct, sessionId } = action;
  const validId = value => typeof value === 'string' && value.length > 0 && value.length < 200 && !value.includes('/');
  if (!validId(answerId) || !validId(runId) || typeof correct !== 'boolean' || (sessionId != null && !validId(sessionId))) fail('Invalid quiz attempt.');
  return recordQuizAttempt({ uid, answerId, runId, correct, sessionId });
});
exports.startTrainerQuiz = functions.https.onCall(async (action, context) => {
  const uid = uidFor(context), id = crypto.randomUUID(), ref = db.doc(`users/${uid}`);
  if (action?.uid && action.uid !== uid) fail('Account changed while starting this quiz.');
  return db.runTransaction(async tx => {
    const user = (await tx.get(ref)).data() || {};
    await assertActiveAccount(tx, uid);
    if (user.trainerPathState?.version !== 3 || user.trainerPathState?.stage !== 'complete') fail('Complete your opening collection before starting a quiz.');
    const eligible = user.leaderboardEligible === true && user.trainerPathState?.version === 3;
    tx.create(ref.collection('quizSessions').doc(id), { startedAt: stamp(), eligible, score: 0, correctCount: 0, bestStreak: 0, completed: false });
    return { id, eligible, selectedTrainerPath: user.selectedTrainerPath || null };
  });
});
exports.trainerCorrectAnswer = functions.https.onCall(async (action, context) => {
  if (action?.uid && action.uid !== uidFor(context)) fail('Account changed while syncing this quiz.');
  const uid = uidFor(context), { coats, breeds, rules } = await catalog(), userRef = db.doc(`users/${uid}`);
  const { config, breedTier, levelForXP, eligibleTier } = rules;
  const { breedId, answeredCoatId, answerId, sessionId } = action;
  const isAbsent = action.isAbsent === true;
  if (![breedId, answeredCoatId, answerId, sessionId].every(v => typeof v === 'string' && v.length && v.length < 200 && !v.includes('/'))) fail('Invalid answer.');
  const breedRef = userRef.collection('breedProgress').doc(breedId), sessionRef = userRef.collection('quizSessions').doc(sessionId), answerRef = sessionRef.collection('answers').doc(answerId);
  return db.runTransaction(async tx => {
    const u = await tx.get(userRef);
    await assertActiveAccount(tx, uid);
    const [b, s, a] = await Promise.all([tx.get(breedRef), tx.get(sessionRef), tx.get(answerRef)]);
    if (a.exists) return { ...a.data().result, duplicate: true };
    const user = u.data() || {}, previous = b.data() || {}, session = s.data();
    if (!session || session.completed || user.trainerPathState?.stage !== 'complete') fail('Start a quiz after completing your collection.');
    if (isAbsent && eligibleTier(levelForXP(user.totalXP)) < 3) fail('Exploration unlocks at Tier 3.');
    const tier = breedTier(user.selectedTrainerPath, breedId);
    const owned = previous.discovered || previous.unlockedCoats?.length;
    // Every available regular tier uses first-correct-answer discovery.
    const legendaryAvailable = config.legendaryTier.slots.some(slot => slot.breedId === breedId)
      && user.trainerPathState.legendaryAvailableBreedIds?.includes(breedId);
    if (!owned && !legendaryAvailable && !user.preservedQuizBreedIds?.includes(breedId) && !(tier === 1 || tier && user.trainerPathState.processedTiers.includes(tier))) fail('This breed is still locked.');
    if (!coats[breedId]?.some(c => c.id === answeredCoatId && c.image_exists)) fail('Invalid coat.');
    // Quiz discoveries award the coat identified in the answer. Default coats
    // remain reserved for starter/path grants, not first correct quiz answers.
    const update = isAbsent ? absentCollectionUpdate(previous) : calculateCollectionUpdate({ wasDiscovered: !!previous.discovered, wasMarkedComplete: !!previous.completed, previousUnlockedCoats: previous.unlockedCoats, availableCoatIds: coats[breedId].map(c => c.id), answeredCoatId, allowNewBreedDiscovery: action.isFirstAttempt === true });
    // Scores are accumulated here, never accepted from game-over payloads. The
    // current quiz still judges answers locally; this is gating, not anti-cheat.
    const correctCount = session.correctCount + 1;
    const streak = Math.max(0, Math.min(correctCount, Math.floor(Number(action.correctStreak) || 0)));
    const streakBonusXP = getStreakBonusXP(streak);
    const starterBonusXP = isAbsent ? 0 : getStarterBonusXP(user, breedId);
    const xpAwarded = 10 + starterBonusXP + (update.isNewBreed ? 25 : 0) + update.newlyUnlockedCoats.length * 15 + streakBonusXP;
    const previousLevel = levelForXP(user.totalXP), totalXP = (Number(user.totalXP) || 0) + xpAwarded, level = levelForXP(totalXP);
    // A coat-only answer cannot change class discovery completion. Avoid reading
    // the whole collection before returning its already-committed coat reward.
    const legendaryBreedIds = update.isNewBreed && config.legendaryTier.slots.some(slot => slot.breedId === breedId) ? [breedId] : [];
    let availability = null;
    if (update.isNewBreed) {
      const records = await tx.get(userRef.collection('breedProgress'));
      const progress = Object.fromEntries(records.docs.map(d => [d.id, d.data()]));
      progress[breedId] = { ...previous, discovered: true, unlockedCoats: update.unlockedCoats };
      const available = eligibleLegendaryBreeds(user, progress, breeds, config.legendaryTier, id => legendaryRewardAvailable(id, coats, breeds));
      availability = legendaryAvailabilityUpdate(user, available, config.legendaryTier);
    }
    const discoveries = [
      ...update.newlyUnlockedCoats.map(coatId => ({ breedId, coatId })),
    ];
    if (discoveries.length) tx.set(userRef, {
      recentlyUnlockedCoats: prependDiscoveries(user.recentlyUnlockedCoats, discoveries),
    }, { merge: true });
    const result = { ...update, legendaryBreedIds, classCompleted: Boolean(availability), xpAwarded, totalXP, level, previousLevel, didLevelUp: level > previousLevel, tierUnlocks: [], rankUps: [], starterBonusXP, streakBonusXP, streakBonusAwarded: streakBonusXP > 0, timesCorrect: (previous.timesCorrect || 0) + 1 };
    tx.create(answerRef, { breedId, answeredCoatId, isAbsent, awardedAt: stamp(), result });
    tx.update(sessionRef, { correctCount, score: session.score + 1, bestStreak: Math.max(session.bestStreak, streak) });
    if (!isAbsent) tx.set(breedRef, { breedId, breedName: config.breeds[breedId]?.name || previous.breedName || breedId, discovered: !!previous.discovered || update.isNewBreed, unlockedCoats: update.unlockedCoats, completed: update.isComplete, timesCorrect: (previous.timesCorrect || 0) + 1, lastCorrectAt: stamp(), ...(update.isNewBreed ? { firstDiscoveredAt: stamp() } : {}), ...(update.didCompleteBreed ? { completedAt: stamp() } : {}) }, { merge: true });
    tx.set(userRef, { totalXP, level, eligibleTrainerTier: eligibleTier(level), progressionUpdatedAt: stamp(), ...(availability ? { trainerPathState: availability } : {}), ownedBreedIds: [...new Set([...(user.ownedBreedIds || []), ...(update.isNewBreed ? [breedId] : [])])], ownedCoatIds: [...new Set([...(user.ownedCoatIds || []), ...update.unlockedCoats])] }, { merge: true });
    return result;
  });
});
exports.finishTrainerQuiz = functions.https.onCall(async ({ sessionId, uid: requestedUid, expectedCorrectCount }, context) => {
  const uid = uidFor(context);
  if (requestedUid && requestedUid !== uid) fail('Account changed while finishing this quiz.');
  const { rules: { levelForXP, eligibleTier } } = await catalog();
  if (typeof sessionId !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(sessionId)) fail('Invalid session.');
  const ref = db.doc(`users/${uid}`), sessionRef = ref.collection('quizSessions').doc(sessionId), recordRef = db.doc(`leaderboardRecords/${uid}`);
  return db.runTransaction(async tx => {
    const u = await tx.get(ref);
    await assertActiveAccount(tx, uid);
    const [s, r] = await Promise.all([tx.get(sessionRef), tx.get(recordRef)]);
    const user = u.data() || {}, session = s.data(); if (!session) fail('Session unavailable.');
    if (session.completed) return session.result || { eligible: false };
    if (expectedCorrectCount != null && (!Number.isInteger(expectedCorrectCount) || expectedCorrectCount !== session.correctCount)) fail('Waiting for every quiz answer to sync.');
    // Personal records include practice runs; leaderboard records still require
    // eligibility at the start of the session. Recover earlier completed runs
    // once for existing players so a lower score cannot become a false record.
    let previousPersonalHighScore = Math.max(user.personalHighScore || 0, r.data()?.highScore || 0);
    if (!Number.isFinite(user.personalHighScore)) {
      const history = await tx.get(ref.collection('quizSessions').where('completed', '==', true));
      for (const prior of history.docs) previousPersonalHighScore = Math.max(previousPersonalHighScore, Number(prior.data().score) || 0);
    }
    const personalHighScore = Math.max(previousPersonalHighScore, session.score);
    const date = new Date(), today = date.toISOString().slice(0,10);
    const xpAwarded = user.lastDailyQuizBonusDate === today ? 0 : 25;
    const totalXP = (Number(user.totalXP) || 0) + xpAwarded, level = levelForXP(totalXP);
    if (xpAwarded) tx.set(ref, { totalXP, level, eligibleTrainerTier: eligibleTier(level), lastDailyQuizBonusDate: today, lastQuizCompletedAt: stamp() }, { merge: true });
    tx.set(ref, { personalHighScore }, { merge: true });
    let result = { eligible: false, personalHighScore, previousPersonalHighScore,
      isNewPersonalHighScore: session.score > previousPersonalHighScore,
      xpAwarded, totalXP, level, previousLevel: levelForXP(user.totalXP), didLevelUp: level > levelForXP(user.totalXP), awarded: xpAwarded > 0, tierUnlocks: [], rankUps: [] };
    if (session.eligible && user.leaderboardEligible === true) {
      date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7); const week = date.toISOString().slice(0,10);
      const old = r.data() || {}, previousHighScore = old.highScore || 0;
      const records = { highScore: Math.max(previousHighScore, session.score), bestStreak: Math.max(old.bestStreak || 0, session.bestStreak), weeklyScoreWeek: week, weeklyHighScore: Math.max(old.weeklyScoreWeek === week ? old.weeklyHighScore || 0 : 0, session.score) };
      tx.set(recordRef, { ...records, username: user.username || 'Trainer', totalXP, updatedAt: stamp() });
      tx.set(ref, { competitiveRecords: records }, { merge: true });
      result = { ...result, ...records, eligible: true, previousHighScore, isNewHighScore: session.score > previousHighScore };
    }
    tx.update(sessionRef, { completed: true, completedAt: stamp(), result });
    return result;
  });
});
