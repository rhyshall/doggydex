const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let reset, now = 0;
const requests = [];
const auth = { currentUser: { uid: 'self' } };
const context = vm.createContext({
  setTimeout, clearTimeout, auth, functions: {}, Date: { now: () => now },
  onAuthStateChanged: (_, callback) => { reset = callback; },
  httpsCallable: (_, name) => payload => {
    assert.equal(name, 'getPublicTrainer');
    return new Promise((resolve, reject) => requests.push({ payload, resolve, reject }));
  },
});
vm.runInContext(fs.readFileSync('lib/public-trainer-store.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export function/g, 'function'), context);
async function main() {
  const first = context.loadPublicTrainer('other');
  assert.equal(context.loadPublicTrainer('other'), first, 'Profile and collection share an in-flight read');
  const data = { profile: { username: 'Bandit' }, records: {} };
  await Promise.resolve();
  requests[0].resolve({ data });
  assert.equal(await first, data);
  assert.equal(await context.loadPublicTrainer('other'), data);
  assert.equal(requests.length, 1);
  now = 31000;
  const refreshed = context.loadPublicTrainer('other');
  await Promise.resolve();
  assert.equal(requests.length, 2);
  requests[1].reject(Error('Offline'));
  await assert.rejects(refreshed, /Offline/);
  const retry = context.loadPublicTrainer('other');
  await Promise.resolve();
  assert.equal(requests.length, 3, 'Errors are not cached');
  auth.currentUser = { uid: 'different' }; reset(auth.currentUser);
  requests[2].resolve({ data });
  await assert.rejects(retry, /Account changed/);
  const changed = context.loadPublicTrainer('other');
  await Promise.resolve();
  requests[3].resolve({ data }); await changed;
  auth.currentUser = null; reset();
  await assert.rejects(context.loadPublicTrainer('other'), /Sign in/);
  console.log('PASS: in-flight deduplication, cache expiry, retries, session isolation and sign-out');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
