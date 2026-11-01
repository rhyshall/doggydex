const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const auth = { currentUser: null };
let authStarts = 0, profileStarts = 0, authStops = 0, profileStops = 0, initializations = 0;
let authCallback, profileCallback, rejectInitialization;
const source = fs.readFileSync('hooks/use-trainer-profile.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
const c = vm.createContext({ auth, db: {}, doc: (_, ...parts) => parts.join('/'),
  onAuthStateChanged: (_, callback) => { authStarts++; authCallback = callback; return () => authStops++; },
  onSnapshot: (_, callback) => { profileStarts++; profileCallback = callback; return () => profileStops++; },
  initializeUserOnboarding: () => { initializations++; return new Promise((resolve, reject) => { rejectInitialization = reject; }); },
});
vm.runInContext(source + '\nthis.api = { subscribe, getSnapshot, retry, getLoadedTrainerProfile };', c);
async function run() {
  const a = c.api.subscribe(() => {}), b = c.api.subscribe(() => {}), d = c.api.subscribe(() => {});
  assert.equal(authStarts, 1, 'Three consumers share one auth listener');
  auth.currentUser = { uid: 'a' }; authCallback(auth.currentUser);
  assert.equal(profileStarts, 1);
  profileCallback({ data: () => ({ onboarding: {}, username: 'A' }) });
  assert.equal(initializations, 0, 'Existing profiles avoid redundant initialization reads');
  assert.equal(c.api.getSnapshot().profile.username, 'A');
  assert.equal(c.api.getLoadedTrainerProfile('a').username, 'A');
  assert.equal(c.api.getLoadedTrainerProfile('b'), null);
  const oldCallback = profileCallback;
  auth.currentUser = { uid: 'b' }; authCallback(auth.currentUser);
  assert.equal(c.api.getSnapshot().profile, null, 'Account change clears old profile immediately');
  assert.equal(c.api.getLoadedTrainerProfile('a'), null);
  assert.equal(c.api.getLoadedTrainerProfile('b'), null);
  oldCallback({ data: () => ({ onboarding: {}, username: 'stale' }) });
  assert.equal(c.api.getSnapshot().profile, null);
  profileCallback({ data: () => undefined }); profileCallback({ data: () => undefined });
  assert.equal(initializations, 1, 'Missing profile initializes only once');
  profileCallback({ data: () => ({ onboarding: {}, username: 'B' }) });
  rejectInitialization(Error('late network failure')); await Promise.resolve(); await Promise.resolve();
  assert.equal(c.api.getSnapshot().profile.username, 'B', 'Late initializer errors cannot erase live data');
  a(); b(); assert.equal(authStops, 0);
  d(); assert.equal(authStops, 1); assert.equal(profileStops, 2);
  assert.equal(c.api.getSnapshot().profile, null, 'Last unsubscribe releases personal data');
  const e = c.api.subscribe(() => {}); c.api.retry(); assert.equal(authStarts, 3);
  e();
  console.log('PASS: one shared listener, no redundant initialization, account isolation, stale callback protection, single migration, teardown and retry.');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
