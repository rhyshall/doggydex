const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('lib/quiz-sync-store.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');

function mount(os, browserWindow) {
  const wakes = [], futureWakes = [], listeners = new Map();
  let authCallback, authRemoved = false, appRemoved = false;
  const context = vm.createContext({
    ...(browserWindow === undefined ? {} : { window: browserWindow }),
    futureDiscoverySync: { wake: uid => futureWakes.push(uid) },
    Platform: { OS: os }, AsyncStorage: {}, auth: {},
    createQuizSyncQueue: options => ({ wake: uid => { if (!options.storagePrefix) wakes.push(uid); } }),
    onAuthStateChanged: (_, callback) => {
      authCallback = callback;
      return () => { authRemoved = true; };
    },
    AppState: { addEventListener: (event, callback) => {
      assert.equal(event, 'change');
      listeners.set(event, callback);
      return { remove: () => { appRemoved = true; listeners.delete(event); } };
    } },
  });
  vm.runInContext(source, context);
  const cleanup = context.startQuizSync();
  authCallback(null);
  assert.equal(wakes.length, 0);
  authCallback({ uid: 'trainer' });
  assert.deepEqual(wakes, ['trainer']);
  listeners.get('change')('background');
  assert.equal(wakes.length, 1);
  listeners.get('change')('active');
  assert.equal(wakes.length, 2, 'Native foreground resumes syncing');
  return { wakes, cleanup: () => {
    assert.deepEqual(futureWakes, wakes, 'Future discoveries resume alongside quiz saves');
    cleanup();
    assert.ok(authRemoved && appRemoved, 'Both subscriptions are cleaned up');
    assert.equal(listeners.size, 0);
  } };
}

for (const os of ['android', 'ios']) {
  mount(os, {}).cleanup(); // Native window exists but has no DOM methods.
  mount(os, {
    addEventListener() { throw Error('Native must never register DOM events'); },
    removeEventListener() { throw Error('Native must never remove DOM events'); },
  }).cleanup();
}
mount('web', undefined).cleanup(); // Server rendering.
mount('web', {}).cleanup();
const onlineListeners = new Set();
const browserWindow = {
  addEventListener(event, callback) { assert.equal(event, 'online'); onlineListeners.add(callback); },
  removeEventListener(event, callback) { assert.equal(event, 'online'); assert.ok(onlineListeners.delete(callback)); },
};
for (let i = 0; i < 2; i++) {
  const instance = mount('web', browserWindow);
  assert.equal(onlineListeners.size, 1, 'Remount must not accumulate listeners');
  for (const callback of onlineListeners) callback();
  assert.equal(instance.wakes.length, 3, 'Web reconnect wakes the queue');
  instance.cleanup();
  assert.equal(onlineListeners.size, 0);
}
console.log('PASS: native startup without DOM APIs, foreground recovery, web reconnect, and subscription cleanup');
