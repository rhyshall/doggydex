import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from './firebase-services';
import { setAudience } from './audience-session';
import { prepareUpdateSignIn } from './update-sign-in';

let current = { status: 'loading', uid: null };
let generation = 0;
let observingAuth = false;
const listeners = new Set();
function publish(next) {
  current = next;
  setAudience(next.status === 'ready' ? next.audience : 'unknown');
  listeners.forEach(listener => listener(getAccountAge()));
}
export function getAccountAge() { return { ...current }; }
export function isAccountAgeVerified(uid) { return current.uid === uid && current.status === 'ready' && auth.currentUser?.uid === uid; }
// Candidate only: the ad adapter additionally requires regional permission and UMP.
export function canRequestVerifiedAgeAds() { return isAccountAgeVerified(current.uid) && ['teen', 'adult'].includes(current.audience); }
export function subscribeAccountAge(listener) {
  listeners.add(listener);
  listener(getAccountAge());
  return () => listeners.delete(listener);
}
// Reopening the form needs no server read; eligibility still requires verification.
export function beginNewAccountAgeVerification(user) {
  if (!user?.uid || auth.currentUser?.uid !== user.uid) return;
  generation++;
  publish({ status: 'ask', uid: user.uid, audience: 'unknown' });
}
export function retryAccountAgeEntry() {
  const uid = auth.currentUser?.uid;
  if (!uid || current.uid !== uid || current.status !== 'blocked') return;
  generation++;
  publish({ status: 'ask', uid, audience: 'unknown' });
}
export async function refreshAccountAge(user) {
  const attempt = ++generation;
  // An unchanged signed-out snapshot must not tear down a pending OAuth screen.
  if (user === null && !auth.currentUser) {
    if (current.status !== 'signed-out') publish({ status: 'signed-out', uid: null });
    return;
  }
  let uid = user?.uid || null;
  publish({ status: 'loading', uid });
  try {
    await waitForAuthInitialization();
    if (attempt !== generation) return;
    uid = (user === undefined ? auth.currentUser : user)?.uid || null;
    if (!uid) { publish({ status: 'signed-out', uid: null }); return; }
    // Never admit from an offline cache or a local boolean.
    const snapshot = await getDocFromServer(doc(db, 'ageEligibility', uid));
    if (attempt !== generation || auth.currentUser?.uid !== uid) return;
    const record = snapshot.data();
    const eligible = record?.version === 1 && record.eligible === true && ['teen', 'adult'].includes(record.audience);
    publish({ status: eligible ? 'ready' : 'ask', uid, audience: eligible ? record.audience : 'unknown' });
  } catch (error) {
    console.warn('Account eligibility initialization failed', error?.code || error?.name);
    if (attempt === generation) publish({ status: 'error', uid });
  }
}
export async function verifyAccountAge(date) {
  const uid = auth.currentUser?.uid;
  if (!uid || current.uid !== uid) throw new Error('Account changed. Please sign in again.');
  const attempt = generation;
  const result = (await httpsCallable(functions, 'verifyAgeEligibility')({ ...date, accountUid: uid })).data;
  if (attempt !== generation || auth.currentUser?.uid !== uid) return;
  if (!result?.eligible) {
    publish({ status: 'blocked', uid });
    return;
  }
  await refreshAccountAge(auth.currentUser);
}
async function waitForAuthInitialization() {
  // Firebase 12's listener attaches a .then without a rejection handler to
  // this promise; authStateReady uses the same listener. Observe restoration
  // first so a storage/initialization failure cannot become an unhandled
  // rejection and leave the gate permanently loading. Keep the public fallback
  // for SDK implementations without this internal promise.
  await (auth._initializationPromise || auth.authStateReady());
  await prepareUpdateSignIn(auth);
  if (!observingAuth) {
    // Register after migration, including when a failed migration is retried.
    onAuthStateChanged(auth, user => {
      // A successful signup already handed this account to the DOB form.
      if (user?.uid === current.uid && current.status === 'ask') return;
      void refreshAccountAge(user);
    });
    observingAuth = true;
  }
}

async function observeAccountAge() {
  try {
    await waitForAuthInitialization();
  } catch (error) {
    console.warn('Authentication restoration failed', error?.code || error?.name);
    publish({ status: 'error', uid: null });
  }
}
void observeAccountAge();
