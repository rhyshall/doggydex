const assert = require('node:assert/strict');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith('demo-')) throw Error('Demo emulator required');
const admin = require('../functions/node_modules/firebase-admin');
admin.initializeApp();
const { initializeApp, deleteApp } = require('firebase/app');
const { initializeFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, collection, setDoc, terminate } = require('firebase/firestore');
const { createPublicTrainer } = require('../functions/public-trainer');
const db = admin.firestore();
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
async function main() {
  await db.doc('users/public-viewer').set({ username: 'Viewer', leaderboardEligible: false });
  await db.doc('users/public-target').set({ username: 'Bandit', email: 'private@example.com', providers: ['password'] });
  await db.doc('users/public-target/breedProgress/beagle').set({ discovered: true, unlockedCoats: ['beagle__black_tan_white'] });
  const apps = [];
  for (const uid of ['public-viewer', 'public-target', null]) {
    const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT, apiKey: 'fake' }, uid || 'anonymous'); apps.push(app);
    const client = initializeFirestore(app, {});
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
    connectFirestoreEmulator(client, host, Number(port), uid ? { mockUserToken: { sub: uid, user_id: uid } } : {});
    if (uid === 'public-target') {
      assert((await getDoc(doc(client, 'users', uid))).exists());
      assert.equal((await getDocs(collection(client, 'users', uid, 'breedProgress'))).size, 1);
    } else {
      await assert.rejects(getDoc(doc(client, 'users', 'public-target')), { code: 'permission-denied' });
      await assert.rejects(getDocs(collection(client, 'users', 'public-target', 'breedProgress')), { code: 'permission-denied' });
      await assert.rejects(setDoc(doc(client, 'users', 'public-target', 'breedProgress', 'beagle'), { discovered: false }), { code: 'permission-denied' });
    }
    await terminate(client);
  }
  const read = createPublicTrainer({ db, HttpsError });
  const result = await read({ uid: 'public-target' }, { auth: { uid: 'public-viewer' } });
  assert.equal(result.profile.username, 'Bandit');
  assert.equal(result.profile.email, undefined);
  assert.equal(result.profile.providers, undefined);
  assert.equal(result.records.beagle.discovered, true);
  assert.equal((await db.doc('users/public-target/breedProgress/beagle').get()).data().discovered, true);
  await Promise.all(apps.map(deleteApp));
  console.log('PASS: real rules protect private documents and cross-account writes; authenticated public callable returns collection');
}
main().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); });
