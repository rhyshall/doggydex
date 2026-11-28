// Explicit nested allowlists prevent account/auth fields reaching public clients.
const pick = (value, keys) => Object.fromEntries(keys.filter(key => value?.[key] !== undefined).map(key => [key, value[key]]));
const millis = value => value?.toMillis?.() ?? (typeof value === 'number' ? value : null);
function publicProfile(user) {
  const profile = pick(user, ['username', 'displayName', 'photoURL', 'profilePhotoBase64', 'profilePhotoContentType', 'profilePhotoDataUrl', 'totalXP', 'trainerStyle', 'leaderboardEligible', 'selectedTrainerPath', 'starterTierAssignments', 'adventurerBreedIds', 'ownedBreedIds', 'preservedQuizBreedIds', 'openingDiscoveryBreedIds']);
  profile.createdAt = millis(user.createdAt || user.created_at);
  profile.firstDiscovery = { ...pick(user.firstDiscovery, ['breedId', 'breedName', 'coatId']), chosenAt: millis(user.firstDiscovery?.chosenAt) };
  profile.onboarding = pick(user.onboarding, ['firstDiscoveryVersion']);
  profile.trainerPathState = { ...pick(user.trainerPathState, ['stage', 'wildcardAssignments']), graduation: pick(user.trainerPathState?.graduation, ['status', 'trainerClass']) };
  profile.competitiveRecords = pick(user.competitiveRecords, ['highScore', 'bestStreak', 'weeklyHighScore', 'weeklyScoreWeek']);
  profile.quizStats = { ...pick(user.quizStats, ['correctAnswers', 'totalAnswers', 'trackedCorrectAnswers', 'historicalAccuracyUnavailable']), startedAt: millis(user.quizStats?.startedAt) };
  profile.collectionMilestones = Object.fromEntries(['ultimateDogMaster', 'doggydexComplete', 'allBreedsUnlocked'].filter(key => user.collectionMilestones?.[key]).map(key => [key, { earnedAt: millis(user.collectionMilestones[key].earnedAt) }]));
  return profile;
}

function createPublicTrainer({ db, HttpsError }) {
  return async (data, context) => {
    const viewer = context.auth?.uid;
    if (!viewer) throw new HttpsError('unauthenticated', 'Sign in to view trainers.');
    const uid = data?.uid;
    if (typeof uid !== 'string' || !uid || uid.length > 128 || uid.includes('/')) throw new HttpsError('invalid-argument', 'Invalid trainer.');
    if (!require('./age-eligibility').isEligible((await db.doc(`ageEligibility/${viewer}`).get()).data())) throw new HttpsError('permission-denied', 'Complete age verification first.');
    const [viewerDeletion, targetDeletion, snapshot] = await Promise.all([
      db.doc(`accountDeletionJobs/${viewer}`).get(), db.doc(`accountDeletionJobs/${uid}`).get(), db.doc(`users/${uid}`).get(),
    ]);
    if (viewerDeletion.exists) throw new HttpsError('permission-denied', 'Account deletion is in progress.');
    if (targetDeletion.exists || !snapshot.exists) throw new HttpsError('not-found', 'Trainer unavailable.', { reason: 'trainer-not-found' });
    const result = { profile: publicProfile(snapshot.data()) };
    if (data.includeCollection !== false) {
      const progress = await db.collection(`users/${uid}/breedProgress`).get();
      result.records = Object.fromEntries(progress.docs.map(doc => {
        const record = doc.data();
        const unlockedCoats = Array.isArray(record.unlockedCoats) ? record.unlockedCoats.filter(id => typeof id === 'string' || typeof id === 'number') : [];
        return [doc.id, {
          breedId: doc.id, breedName: typeof record.breedName === 'string' ? record.breedName : '',
          discovered: record.discovered === true || record.completed === true || unlockedCoats.length > 0,
          completed: record.completed === true, unlockedCoats,
        }];
      }));
    }
    return result;
  };
}
module.exports = { publicProfile, createPublicTrainer };
