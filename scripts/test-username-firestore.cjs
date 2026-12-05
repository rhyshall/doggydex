const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const { initializeApp, deleteApp } = require('firebase/app');
const { initializeFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, deleteDoc, serverTimestamp, terminate, setLogLevel } = require('firebase/firestore/lite');
const cases = require('./username-test-cases.cjs');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith('demo-')) throw Error('A demo Firestore emulator is required');
setLogLevel('silent');
admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const server = admin.firestore();
const uid = 'username-policy-player';
const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT, apiKey: 'fake' });
const client = initializeFirestore(app, {});
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
connectFirestoreEmulator(client, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
const profile = doc(client, 'users', uid);
const forbidden = async (operation, name, path) => assert.rejects(operation, error => error.code === 'permission-denied', `${path} must reject ${JSON.stringify(name)}`);
(async () => {
  await server.doc(`ageEligibility/${uid}`).set({ version: 1, eligible: true, audience: 'teen' });
  for (const [names, allowed] of [[cases.allowed, true], [[...cases.blocked, ...cases.invalid], false]]) {
    for (const name of names) {
      // null is intentionally allowed for a profile awaiting initial name setup.
      if (name === null) continue;
      await server.doc(`users/${uid}`).delete();
      const create = setDoc(profile, { username: name });
      if (allowed) await create; else await forbidden(create, name, 'profile create');
      await server.doc(`users/${uid}`).set({ username: 'ExistingTrainer' });
      const change = updateDoc(profile, { username: name });
      if (allowed) await change; else await forbidden(change, name, 'profile update');
      if (typeof name !== 'string' || !name || name.includes('/') || /[\r\n]/.test(name)) continue;
      const key = name.toLowerCase();
      const index = doc(client, 'usernames', key);
      const payload = { uid, username: name, username_key: key, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
      await server.doc(`usernames/${key}`).delete();
      const reserve = setDoc(index, payload);
      if (allowed) await reserve; else await forbidden(reserve, name, 'index create');
      // Seed a legacy record using Admin, then attempt a direct client update.
      await server.doc(`usernames/${key}`).set({ uid, username: name, username_key: key, createdAt: admin.firestore.Timestamp.now(), updatedAt: admin.firestore.Timestamp.now() });
      const rename = updateDoc(index, { username: name, updatedAt: serverTimestamp() });
      if (allowed) await rename; else await forbidden(rename, name, 'index update');
      await deleteDoc(index);
    }
  }
  // Existing users with newly blocked legacy names can still update unrelated settings.
  await server.doc(`users/${uid}`).set({ username: 'bitch' });
  await updateDoc(profile, { soundEnabled: false });
  await updateDoc(profile, { username: 'Classic' });
  console.log('PASS: real Firestore rules enforce profile create/change and username index create/update, allow legitimate names, and preserve unrelated legacy profile updates.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await terminate(client); await deleteApp(app); await admin.app().delete();
});
