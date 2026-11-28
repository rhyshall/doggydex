const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/update-sign-in.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
const marker = 'doggydex:migration:age-update-sign-in:v1';
function boot(storage, { platform = 'android', failSignOut = false, failWrite = false } = {}) {
  const auth = { currentUser: { uid: 'existing-player' } };
  let signOuts = 0;
  const context = vm.createContext({
    Platform: { OS: platform },
    AsyncStorage: {
      getItem: async key => storage.get(key) ?? null,
      setItem: async (key, value) => { if (failWrite) throw Error('storage unavailable'); storage.set(key, value); },
    },
    signOut: async currentAuth => {
      signOuts++;
      if (failSignOut) throw Error('sign-out failed');
      currentAuth.currentUser = null;
    },
  });
  vm.runInContext(source, context);
  return { auth, run: () => context.prepareUpdateSignIn(auth), get signOuts() { return signOuts; },
    recover() { failSignOut = false; failWrite = false; } };
}
async function accountFlow() {
  const storage = new Map(), reads = [];
  async function launch(failMigration = false) {
    const auth = { currentUser: { uid: 'existing-player' }, _initializationPromise: Promise.resolve() };
    let observer;
    const context = vm.createContext({ auth, db: {}, console: { warn() {} }, Platform: { OS: 'android' },
      AsyncStorage: { getItem: async key => storage.get(key), setItem: async (key, value) => {
        if (failMigration) throw Error('storage unavailable'); storage.set(key, value);
      } },
      signOut: async () => { auth.currentUser = null; }, setAudience() {},
      onAuthStateChanged: (_, listener) => { observer = listener; queueMicrotask(() => listener(auth.currentUser)); },
      doc: (_, collection, uid) => `${collection}/${uid}`,
      getDocFromServer: async path => { reads.push(path); return { data: () => undefined }; },
    });
    vm.runInContext(source, context);
    vm.runInContext(fs.readFileSync('lib/account-age.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), context);
    await new Promise(resolve => setImmediate(resolve));
    return { context, async signIn() { auth.currentUser = { uid: 'existing-player' }; observer(auth.currentUser); await new Promise(resolve => setImmediate(resolve)); },
      recover() { failMigration = false; } };
  }
  const failed = await launch(true);
  assert.equal(failed.context.getAccountAge().status, 'error');
  failed.recover(); await failed.context.refreshAccountAge();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(failed.context.getAccountAge().status, 'signed-out');
  assert.deepEqual(reads, [], 'No DOB lookup before explicit sign-in');
  await failed.signIn();
  assert.equal(failed.context.getAccountAge().status, 'ask', 'Retry restores the observer and proceeds to DOB after sign-in');
  const next = await launch();
  assert.equal(next.context.getAccountAge().status, 'ask', 'Later launches restore the session normally');
}
(async () => {
  const storage = new Map([['dogCollection', 'coats'], ['breedBadges', 'badges'], ['settings', 'sound-off'], ['pending-quiz', 'unsynced']]);
  const original = [...storage];
  const first = boot(storage);
  await Promise.all([first.run(), first.run()]);
  assert.equal(first.signOuts, 1);
  assert.equal(first.auth.currentUser, null, 'Sign-in precedes DOB on first launch after update');
  assert.equal(storage.get(marker), 'done');
  for (const [key, value] of original) assert.equal(storage.get(key), value);
  first.auth.currentUser = { uid: 'existing-player' }; // Successful explicit sign-in.
  await first.run(); assert.equal(first.signOuts, 1);
  const restarted = boot(storage);
  await restarted.run();
  assert.equal(restarted.signOuts, 0, 'Future launches and versions preserve the signed-in session');
  assert.equal(restarted.auth.currentUser.uid, 'existing-player');
  const failedStorage = new Map();
  const failed = boot(failedStorage, { failSignOut: true });
  await assert.rejects(failed.run(), /sign-out failed/);
  assert.equal(failedStorage.has(marker), false);
  assert.equal(failed.auth.currentUser.uid, 'existing-player');
  failed.recover(); await failed.run(); assert.equal(failedStorage.get(marker), 'done');
  const writeFailure = boot(new Map(), { failWrite: true });
  await assert.rejects(writeFailure.run(), /storage unavailable/);
  writeFailure.recover(); await writeFailure.run();
  assert.equal(writeFailure.signOuts, 1, 'Retry after storage failure does not repeat successful sign-out');
  const web = boot(new Map(), { platform: 'web' });
  await web.run(); assert.equal(web.signOuts, 0);
  await accountFlow();
  console.log('PASS: one-time Android update sign-in, concurrent startup, retained progress/settings/pending saves, restart, and failure retry');
})().catch(error => { console.error(error); process.exitCode = 1; });
