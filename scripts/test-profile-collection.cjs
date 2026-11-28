const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window; global.document = dom.window.document; global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const auth = { currentUser: { uid: 'self' } }, listeners = new Set(), requests = [], snapshots = [], timers = new Map(), warnings = [];
let now = 0, timerId = 0, value, key = 0, history = [];
const context = vm.createContext({
  auth, db: {}, functions: {}, catalog: require('../data/dog-breeds.json'),
  Date: { now: () => now }, __DEV__: true, console: { warn: (...args) => warnings.push(args) },
  setTimeout: (fn, delay) => { const id = ++timerId; timers.set(id, { fn, at: now + delay }); return id; }, clearTimeout: id => timers.delete(id),
  useState: React.useState, useEffect: React.useEffect,
  onAuthStateChanged: (_, callback) => { listeners.add(callback); callback(auth.currentUser); return () => listeners.delete(callback); },
  collection: (_, ...parts) => parts.join('/'),
  onSnapshot: (path, receive, fail) => { const entry = { path, receive, fail }; snapshots.push(entry); return () => { entry.stopped = true; }; },
  httpsCallable: (_, name, options) => payload => { assert.equal(name, 'getPublicTrainer'); assert.equal(options.timeout, 15000); return new Promise((resolve, reject) => requests.push({ payload, resolve, reject })); },
});
const load = file => vm.runInContext(fs.readFileSync(file, 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), context);
load('lib/public-trainer-store.js'); load('hooks/use-profile-collection.js');
function Watch({ uid, refresh }) { value = context.useProfileCollection(uid, { refresh }); history.push(value); return React.createElement('div', null, value.loading ? 'loading' : value.error ? 'error' : 'ready'); }
const root = createRoot(document.getElementById('root'));
async function mount(uid, refresh = false) { history = []; await React.act(async () => root.render(React.createElement(Watch, { key: ++key, uid, refresh }))); }
const data = { profile: { username: 'Bandit' }, records: { labrador_retriever: { completed: true, unlockedCoats: ['labrador_retriever__black', 'labrador_retriever__black', 'unknown'] }, beagle: { discovered: true } } };
async function advance(ms) { await React.act(async () => { now += ms; for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); await Promise.resolve(); } }); }
async function main() {
  await mount('other'); assert.equal(value.loading, true); assert.equal(requests[0].payload.uid, 'other'); assert.equal(snapshots.length, 0, 'No direct foreign Firestore read');
  await React.act(async () => requests[0].resolve({ data }));
  assert.equal(value.loading, false); assert.equal(value.discovered, 2); assert.equal(value.coats, 1); assert.equal(value.complete, 1);
  await mount('other'); assert.equal(requests.length, 1, 'Profile-to-Dex navigation reuses the collection'); assert(history.every(s => !s.loading), 'Cached navigation never flashes the spinner');
  await mount('empty'); await React.act(async () => requests.at(-1).resolve({ data: { profile: { username: 'Empty' }, records: {} } }));
  assert.equal(value.loading, false); assert.equal(value.discovered, 0); assert.equal(value.coats, 0);
  for (const code of ['functions/permission-denied', 'functions/unavailable']) {
    await mount(code.replace('/', '-')); await React.act(async () => requests.at(-1).reject(Object.assign(Error('Synthetic failure'), { code })));
    assert.equal(value.loading, false); assert.equal(value.error, true); assert(value.message); assert(warnings.at(-1)[1].code === code);
  }
  await mount('hang'); const hung = requests.at(-1); await advance(15001);
  assert.equal(value.error, true, 'Unresolved auth/network preflight must terminate'); assert.equal(value.loading, false);
  await mount('hang', true); const retry = requests.at(-1); assert.notEqual(retry, hung, 'Retry cannot reuse poisoned pending promise');
  await React.act(async () => hung.resolve({ data })); assert.equal(value.loading, true, 'Late timed-out result cannot overwrite the retry');
  await React.act(async () => retry.resolve({ data })); assert.equal(value.loading, false);
  const before = requests.length;
  for (const uid of [undefined, '', 'bad/path']) { await mount(uid); assert.equal(value.loading, false); assert.equal(value.error, true); }
  assert.equal(requests.length, before);
  await mount('missing'); await React.act(async () => requests.at(-1).reject(Object.assign(Error('Missing trainer'), { code: 'functions/not-found', details: { reason: 'trainer-not-found' } })));
  assert.equal(value.unavailable, true); assert.equal(value.loading, false);
  await mount('malformed'); await React.act(async () => requests.at(-1).resolve({ data: { profile: {}, records: null } })); assert.equal(value.error, true);
  await mount('self'); assert.equal(snapshots.at(-1).path, 'users/self/breedProgress');
  await React.act(async () => snapshots.at(-1).receive({ docs: [] })); assert.equal(value.loading, false); assert.equal(value.discovered, 0);
  await mount('switch'); const old = requests.at(-1);
  await React.act(async () => { auth.currentUser = null; [...listeners].forEach(fn => fn(null)); });
  assert.equal(value.signInRequired, true); assert.equal(value.loading, false);
  await React.act(async () => old.resolve({ data })); assert.equal(value.signInRequired, true, 'No stale collection after sign-out');
  await React.act(async () => root.unmount()); assert(snapshots.every(s => s.stopped));
  assert.equal(timers.size, 0, 'All request and hook timers cleaned up');
  console.log('PASS: real React collection loading, cached navigation, target UID, empty/own collections, invalid/missing IDs, permissions/network/timeouts, retry, malformed payloads and session cleanup');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
