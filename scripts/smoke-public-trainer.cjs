// Uses only generated synthetic accounts/documents and removes them in finally.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
require('dotenv').config({ quiet: true });
const { initializeApp: initializeAdmin, cert } = require('firebase-admin/app');
const { getAuth: adminAuthFor } = require('firebase-admin/auth');
const { getFirestore: adminDBFor } = require('firebase-admin/firestore');
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, signInWithCustomToken } = require('firebase/auth');
const { getFunctions, httpsCallable } = require('firebase/functions');
if (!process.argv.includes('--live-smoke')) throw Error('Explicit --live-smoke required');
const projectId = 'doggydex-f83a1';
initializeAdmin({ credential: cert(require('../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json')) });
const adminAuth = adminAuthFor(), db = adminDBFor();
const viewer = `public-profile-smoke-${randomUUID()}`, target = `public-profile-smoke-${randomUUID()}`;
let app;
async function main() {
  try {
    await adminAuth.createUser({ uid: viewer });
    await db.doc(`users/${target}`).set({ username: 'PublicProfileSmoke', email: 'private-smoke@example.invalid', providers: ['password'], totalXP: 100 });
    await db.doc(`users/${target}/breedProgress/beagle`).set({ discovered: true, unlockedCoats: ['beagle__black_tan_white'] });
    app = initializeApp({ projectId, apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY });
    await signInWithCustomToken(getAuth(app), await adminAuth.createCustomToken(viewer));
    const token = await getAuth(app).currentUser.getIdToken(true);
    const call = httpsCallable(getFunctions(app), 'getPublicTrainer');
    let data;
    try { data = (await call({ uid: target })).data; }
    catch (error) {
      const diagnostic = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/getPublicTrainer`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { uid: target } }),
      });
      const body = await diagnostic.text();
      console.log('Callable diagnostic:', diagnostic.status, body.slice(0, 400));
      throw error;
    }
    assert.equal(data.profile.username, 'PublicProfileSmoke');
    assert.equal(data.profile.email, undefined);
    assert.equal(data.profile.providers, undefined);
    assert.equal(data.records.beagle.discovered, true);
    console.log('PASS: deployed callable serves public profile and collection to an authenticated player without leaderboard eligibility.');
    await assert.rejects(call({ uid: `${target}-missing` }), e => e.code === 'functions/not-found' && e.details?.reason === 'trainer-not-found');
    console.log('PASS: missing trainer carries explicit details distinct from a missing backend.');
    const response = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${target}`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(response.status, 403, 'Private account document must be denied');
    console.log('PASS: direct private account access denied by deployed Firestore rules.');
  } finally {
    await db.doc(`users/${target}/breedProgress/beagle`).delete();
    await db.doc(`users/${target}`).delete();
    await adminAuth.deleteUser(viewer).catch(error => { if (error.code !== 'auth/user-not-found') throw error; });
    if (app) await deleteApp(app);
    console.log('Synthetic test identity and documents removed.');
  }
}
main().then(() => process.exit(0)).catch(error => { console.error(error.code || '', error.message); process.exit(1); });
