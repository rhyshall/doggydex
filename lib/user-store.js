import { collection, doc, getDoc, getDocFromServer, getDocsFromServer, limit, query, runTransaction, serverTimestamp, setDoc, where } from 'firebase/firestore';

import { db } from './firebase-services';
import { getUsernameValidationError, INVALID_USERNAME_ERROR_CODE } from './username-validation';
import { canShowTutorial, guidedTutorialProgressPatch, initialOnboardingState, ONBOARDING_VERSION } from './onboarding-rules';

const USERS_COLLECTION = 'users';
const USERNAMES_COLLECTION = 'usernames';
const META_COLLECTION = '_meta';
const USER_ID_COUNTER_DOC = 'user_id_counter';
export const USERNAME_TAKEN_ERROR_CODE = 'username/taken';

function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function toUsernameKey(value) {
  return normalizeUsername(value).toLowerCase();
}

function buildUsernameTakenError(username) {
  const error = new Error(`Trainer Name "${username}" is already taken.`);
  error.code = USERNAME_TAKEN_ERROR_CODE;
  return error;
}

function isPermissionDeniedError(error) {
  const code = error?.code;
  return (
    code === 'permission-denied'
    || code === 'firestore/permission-denied'
    || code === 'unauthenticated'
    || code === 'firestore/unauthenticated'
  );
}

function toPositiveInteger(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }

  if (typeof value === 'string' && /^[0-9]+$/.test(value)) {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }

  return null;
}

async function writeUserProfileWithRetry(user, userRef, payload) {
  const write = async () => {
    // Transactions reject when offline rather than queuing a write forever
    // while startup waits for its acknowledgement.
    // A concurrent sign-in or an ambiguous create response must not reset a
    // profile's counters. Initialize them only on the actual first write.
    await runTransaction(db, async transaction => {
      const current = await transaction.get(userRef);
      const { quizStats, totalXP, level, ...profileFields } = payload;
      transaction.set(userRef, current.exists() || !quizStats ? profileFields : {
        ...profileFields, quizStats, totalXP, level,
      }, { merge: true });
    });
  };
  try {
    await write();
    return;
  } catch (error) {
    if (!isPermissionDeniedError(error) || typeof user?.getIdToken !== 'function') {
      throw error;
    }
  }

  await user.getIdToken(true);
  await write();
}

export function hasUsername(value) {
  return normalizeUsername(value).length > 0;
}

export async function initializeUserOnboarding(user) {
  if (!user?.uid) return null;
  const userRef = doc(db, USERS_COLLECTION, user.uid);
  // A server read prevents an empty/offline cache from enrolling an old account.
  const snapshot = await getDocFromServer(userRef);
  if (snapshot.data()?.onboarding) return snapshot.data().onboarding;

  let hasLegacyProgress = false;
  if (!snapshot.exists()) {
    const [progress, breeds, coats, badges] = await Promise.all([
      getDocFromServer(doc(db, 'userProgress', user.uid)),
      getDocsFromServer(query(collection(db, USERS_COLLECTION, user.uid, 'breedProgress'), limit(1))),
      getDocsFromServer(query(collection(db, 'user_coats'), where('user_id', '==', user.uid), limit(1))),
      getDocsFromServer(query(collection(db, 'user_breed_badges'), where('user_id', '==', user.uid), limit(1))),
    ]);
    hasLegacyProgress = progress.exists() || !breeds.empty || !coats.empty || !badges.empty;
  }

  return runTransaction(db, async (transaction) => {
    const current = await transaction.get(userRef);
    if (current.data()?.onboarding) return current.data().onboarding;
    const onboarding = initialOnboardingState({
      profileExists: current.exists(),
      profile: current.data(),
      hasLegacyProgress,
    });
    transaction.set(userRef, {
      ...(!current.exists() && !hasLegacyProgress ? { totalXP: 0, level: 1 } : {}),
      onboarding: { ...onboarding, initializedAt: serverTimestamp() },
    }, { merge: true });
    return onboarding;
  });
}

// Atomic claims deduplicate simultaneous devices. A failed claim shows no hint,
// so an interrupted/offline session can safely try again on the next occurrence.
export async function claimUserTutorial(uid, flag) {
  if (!uid) return false;
  const ref = doc(db, USERS_COLLECTION, uid);
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!canShowTutorial(snapshot.data()?.onboarding, flag)) return false;
    transaction.set(ref, { onboarding: { [flag]: true, updatedAt: serverTimestamp() } }, { merge: true });
    return true;
  });
}

export async function markFirstQuizStarted(uid) {
  if (!uid) return;
  // A merge updates local listeners immediately and queues for sync offline.
  await setDoc(doc(db, USERS_COLLECTION, uid), {
    onboarding: { hasStartedFirstQuiz: true },
  }, { merge: true });
}

export async function saveGuidedTutorialProgress(uid, correctAnswers) {
  if (!uid) throw new Error('Sign in to save tutorial progress.');
  return runTransaction(db, async (transaction) => {
    const ref = doc(db, USERS_COLLECTION, uid);
    const snapshot = await transaction.get(ref);
    const state = snapshot.data()?.onboarding;
    if (state?.version !== ONBOARDING_VERSION || state.eligible !== true) {
      throw new Error('This account is not enrolled in the tutorial.');
    }
    const patch = guidedTutorialProgressPatch(state, correctAnswers);
    transaction.set(ref, { onboarding: { ...patch, updatedAt: serverTimestamp() } }, { merge: true });
    return patch;
  });
}

export async function completeFirstQuizOnboarding(uid) {
  if (!uid) return;
  const ref = doc(db, USERS_COLLECTION, uid);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const state = snapshot.data()?.onboarding;
    if (state?.version !== ONBOARDING_VERSION || state.hasCompletedFirstQuiz) return;
    transaction.set(ref, { onboarding: { hasCompletedFirstQuiz: true, completedAt: serverTimestamp() } }, { merge: true });
  });
}

export async function upsertUserProfile(user) {
  if (!user?.uid) {
    return;
  }

  // Initialize before creating the profile, never from a missing boolean later.
  // Authentication remains usable if onboarding cannot reach the server.
  try {
    await initializeUserOnboarding(user);
  } catch (error) {
    console.warn('Could not initialize player onboarding', error);
  }

  const providerIds = Array.isArray(user.providerData)
    ? user.providerData
      .map((provider) => provider?.providerId)
      .filter(Boolean)
    : [];

  const userRef = doc(db, USERS_COLLECTION, user.uid);
  const counterRef = doc(db, META_COLLECTION, USER_ID_COUNTER_DOC);
  const normalizedDisplayName = normalizeUsername(user.displayName);

  // A read failure is not proof of a new account. Never manufacture default
  // rank/photo/settings fields from an unavailable or empty local cache.
  const existingSnapshot = await getDocFromServer(userRef);

  const existingData = existingSnapshot?.exists() ? existingSnapshot.data() : null;
  const existingNumericId = toPositiveInteger(existingData?.id);
  const isExistingProfile = existingSnapshot?.exists() ?? false;

  const createdAtValue = isExistingProfile
    ? (existingData?.created_at ?? existingData?.createdAt ?? serverTimestamp())
    : serverTimestamp();

  const dateCreatedValue = isExistingProfile
    ? (existingData?.date_created ?? existingData?.created_at ?? existingData?.createdAt ?? serverTimestamp())
    : serverTimestamp();

  const profilePayload = {
    user_id: user.uid,
    uid: user.uid,
    email: user.email ?? null,
    photoURL: existingData?.profilePhotoBase64
      ? (existingData?.photoURL || user.photoURL || null)
      : (existingData?.profilePhotoDataUrl || user.photoURL || null),
    emailVerified: Boolean(user.emailVerified),
    providers: providerIds,
    date_created: dateCreatedValue,
    created_at: createdAtValue,
    createdAt: createdAtValue,
    last_login: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...(!isExistingProfile ? { totalXP: 0, level: 1, quizStats: {
      correctAnswers: 0, trackedCorrectAnswers: 0, totalAnswers: 0, startedAt: serverTimestamp(), historicalAccuracyUnavailable: false,
    } } : {}),
    trainerRank: typeof existingData?.trainerRank === 'string'
      ? existingData.trainerRank
      : 'Puppy Trainer',
  };

  if (normalizedDisplayName) {
    profilePayload.displayName = normalizedDisplayName;
  }

  if (existingNumericId != null) {
    profilePayload.id = existingNumericId;
  }

  await writeUserProfileWithRetry(user, userRef, profilePayload);

  if (existingNumericId != null) {
    return;
  }

  const runUserIdAssignmentTransaction = async () => {
    await runTransaction(db, async (transaction) => {
      const userSnapshot = await transaction.get(userRef);
      const userData = userSnapshot.exists() ? userSnapshot.data() : null;
      const persistedUserId = toPositiveInteger(userData?.id);

      if (persistedUserId != null) {
        return;
      }

      const counterSnapshot = await transaction.get(counterRef);
      const currentCounter = toPositiveInteger(counterSnapshot.data()?.last_id) ?? 0;
      const nextUserId = currentCounter + 1;

      transaction.set(
        counterRef,
        {
          last_id: nextUserId,
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );

      transaction.set(
        userRef,
        {
          id: nextUserId,
          last_login: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
  };

  try {
    await runUserIdAssignmentTransaction();
  } catch (error) {
    if (isPermissionDeniedError(error) && typeof user.getIdToken === 'function') {
      try {
        await user.getIdToken(true);
        await runUserIdAssignmentTransaction();
      } catch (retryError) {
        console.warn('Unable to assign sequential user id', retryError);
      }
      return;
    }

    console.warn('Unable to assign sequential user id', error);
  }
}

export async function getUserProfileUsername(uid) {
  if (!uid) {
    return null;
  }

  const ref = doc(db, USERS_COLLECTION, uid);
  const snapshot = await getDoc(ref);

  if (!snapshot.exists()) {
    return null;
  }

  const normalized = normalizeUsername(snapshot.data()?.username);

  if (!normalized) {
    return null;
  }

  const usernameKey = toUsernameKey(normalized);

  if (!usernameKey) {
    return null;
  }

  try {
    const usernameRef = doc(db, USERNAMES_COLLECTION, usernameKey);
    const usernameSnapshot = await getDoc(usernameRef);

    if (!usernameSnapshot.exists()) {
      return null;
    }

    const ownerUid = usernameSnapshot.data()?.uid;

    if (ownerUid !== uid) {
      return null;
    }

    return normalized;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return normalized;
    }

    throw error;
  }
}

export async function isUsernameAvailable(username, currentUid = null) {
  const normalizedUsername = normalizeUsername(username);
  if (getUsernameValidationError(normalizedUsername)) return false;
  const usernameKey = toUsernameKey(normalizedUsername);

  if (!normalizedUsername || !usernameKey) {
    return false;
  }

  try {
    const usernameRef = doc(db, USERNAMES_COLLECTION, usernameKey);
    const usernameSnapshot = await getDoc(usernameRef);

    if (!usernameSnapshot.exists()) {
      return true;
    }

    const ownerUid = usernameSnapshot.data()?.uid;

    if (currentUid && ownerUid === currentUid) {
      return true;
    }

    return false;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return null;
    }

    throw error;
  }
}

export async function setUserProfileUsername(user, username) {
  if (!user?.uid) {
    throw new Error('Missing authenticated user.');
  }

  const normalizedUsername = normalizeUsername(username);
  const validationError = getUsernameValidationError(normalizedUsername);
  if (validationError) {
    const error = new Error(validationError);
    error.code = INVALID_USERNAME_ERROR_CODE;
    throw error;
  }
  const usernameKey = toUsernameKey(normalizedUsername);

  if (!normalizedUsername || !usernameKey) {
    throw new Error('Trainer Name is required.');
  }

  try {
    await upsertUserProfile(user);
  } catch (profileError) {
    console.warn('Failed to sync user profile before saving username', profileError);
  }

  const userRef = doc(db, USERS_COLLECTION, user.uid);
  const usernameRef = doc(db, USERNAMES_COLLECTION, usernameKey);

  const userPayload = {
    user_id: user.uid,
    uid: user.uid,
    email: user.email ?? null,
    username: normalizedUsername,
    username_key: usernameKey,
    displayName: normalizedUsername,
    updatedAt: serverTimestamp(),
    last_login: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (transaction) => {
      const usernameSnapshot = await transaction.get(usernameRef);

      if (usernameSnapshot.exists()) {
        const ownerUid = usernameSnapshot.data()?.uid;
        if (ownerUid !== user.uid) {
          throw buildUsernameTakenError(normalizedUsername);
        }
      }

      const userSnapshot = await transaction.get(userRef);
      const existingUsername = normalizeUsername(userSnapshot.data()?.username);
      const existingUsernameKey = toUsernameKey(existingUsername);

      let previousUsernameRef = null;
      let previousUsernameSnapshot = null;

      if (existingUsernameKey && existingUsernameKey !== usernameKey) {
        previousUsernameRef = doc(db, USERNAMES_COLLECTION, existingUsernameKey);
        previousUsernameSnapshot = await transaction.get(previousUsernameRef);
      }

      if (
        previousUsernameRef
        && previousUsernameSnapshot?.exists()
        && previousUsernameSnapshot.data()?.uid === user.uid
      ) {
        transaction.delete(previousUsernameRef);
      }

      transaction.set(
        usernameRef,
        {
          uid: user.uid,
          username: normalizedUsername,
          username_key: usernameKey,
          updatedAt: serverTimestamp(),
          createdAt: usernameSnapshot.exists()
            ? usernameSnapshot.data()?.createdAt ?? serverTimestamp()
            : serverTimestamp(),
        }
      );

      transaction.set(
        userRef,
        userPayload,
        { merge: true }
      );
    });
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      throw error;
    }

    await setDoc(userRef, userPayload, { merge: true });
  }

  return normalizedUsername;
}
