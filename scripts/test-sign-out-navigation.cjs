const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const home = fs.readFileSync('app/(tabs)/index.jsx', 'utf8');
const logoutBody = home.match(/async function handleSignOut\(\) \{([\s\S]*?)\n  \}\n/)[1];
const auth = { currentUser: { uid: 'a' } };
let navigation = 0;
const context = vm.createContext({ auth, console, isSigningOut: false, playTouchSound() {},
  router: { replace() { navigation++; } },
  logoutUserSession: async () => { auth.currentUser = null; },
  setIsProfileMenuOpen() {}, setSignOutError() {}, setIsSigningOut() {},
});
const account = fs.readFileSync('app/account.jsx', 'utf8');
const effect = account.match(/useEffect\(\(\) => \{\s*let active = true;\s*let generation = 0;([\s\S]*?)\n  \}, \[\]\);/)[0];
let callback, cleanup, resolveProfile, writes = 0;
const delayed = new Promise(resolve => { resolveProfile = resolve; });
const scope = vm.createContext({ auth, console, db: {},
  useEffect(fn) { cleanup = fn(); },
  onAuthStateChanged(_, fn) { callback = fn; return () => {}; },
  doc: () => ({}), getDoc: () => delayed,
  getUserProfileUsername: async () => 'Old account', resolveProfilePhotoURL: () => null,
  setUser() {}, setUsername() { writes++; }, setSavedUsername() { writes++; }, setPhotoURL() { writes++; }, setHasCustomPhoto() { writes++; }, setLoading() { writes++; },
});
(async () => {
  await vm.runInContext(`(async () => {${logoutBody}})()`, context);
  assert.equal(auth.currentUser, null); assert.equal(navigation, 0, 'Sign-out dispatches no competing authenticated route');
  auth.currentUser = { uid: 'a' };
  vm.runInContext(effect, scope);
  const pending = callback(auth.currentUser);
  auth.currentUser = null; await callback(null); cleanup();
  resolveProfile({ data: () => ({}) }); await pending;
  assert.equal(writes, 0, 'Old profile request cannot publish after sign-out/unmount');
  for (const file of ['app/about.jsx', 'app/settings.jsx']) assert(!fs.readFileSync(file, 'utf8').includes('onAuthStateChanged'), 'Root owns auth navigation');
  assert(!account.includes("if (!firebaseUser) { router.replace('/doggydex')"));
  console.log('PASS: sign-out has no competing route dispatch; delayed account callback is cancelled; passive screens defer to root guard.');
})().catch(error => { console.error(error); process.exitCode = 1; });
