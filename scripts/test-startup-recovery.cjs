const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const React = require('react');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window;
global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = require('react-dom/client');
const flush = () => new Promise(resolve => setImmediate(resolve));
const source = file => fs.readFileSync(file, 'utf8');
const compile = file => babel.transformSync(source(file), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
}).code;

async function splashAndErrors() {
  let hidden = 0, held = 0;
  const View = ({ children, onLayout }) => {
    React.useEffect(() => { onLayout?.(); }, [onLayout]);
    return React.createElement('div', null, children);
  };
  const context = vm.createContext({
    React, Component: React.Component, console: { warn() {}, error() {} },
    Platform: { OS: 'android' }, StyleSheet: { create: x => x }, View,
    Text: ({ children }) => React.createElement('span', null, children),
    Pressable: ({ children, onPress }) => React.createElement('button', { onClick: onPress }, children),
    SplashScreen: { preventAutoHideAsync: async () => { held++; }, setOptions() {}, hideAsync: async () => { hidden++; } },
  });
  vm.runInContext(compile('components/startup-shell.jsx') + '\nglobalThis.Shell = StartupShell;', context);
  const root = createRoot(document.getElementById('root'));
  for (const state of ['signed-out', 'ask', 'ready', 'error']) {
    await React.act(async () => root.render(React.createElement(context.Shell, { key: state }, state)));
    assert(document.body.textContent.includes(state));
  }
  assert.equal(held, 1);
  assert.equal(hidden, 4, 'Every initial auth state releases the native splash without mounting a specific gate');
  let crash = true;
  function App() { if (crash) throw Error('release module failed'); return React.createElement('span', null, 'Recovered'); }
  const previous = console.error;
  console.error = () => {};
  try {
    await React.act(async () => root.render(React.createElement(context.Shell, { key: 'failure' }, React.createElement(App))));
    assert.match(document.body.textContent, /Unable to open DoggyDex/);
    crash = false;
    await React.act(async () => document.querySelector('button').click());
    assert.match(document.body.textContent, /Recovered/);
  } finally { console.error = previous; }
  await React.act(async () => root.unmount());
}

async function upgrade() {
  // The legacy snapshot has progress/settings but no DOB or age flag.
  const legacy = { username: 'Scout', totalXP: 54321, level: 42, settings: { sound: false }, ownedCoatIds: ['coat-1'] };
  const original = JSON.stringify(legacy), writes = [];
  let exists = true, fail = false;
  const auth = { currentUser: { uid: 'persisted-production-uid' } };
  const ctx = vm.createContext({ auth, db: {}, doc: (_, collection, uid) => `${collection}/${uid}`,
    getDocFromServer: async () => { if (fail) throw Error('offline'); return { exists: () => exists, data: () => legacy }; },
    upsertUserProfile: async user => writes.push(user.uid),
  });
  vm.runInContext(source('lib/startup-profile.js').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), ctx);
  await ctx.ensureStartupProfile(auth.currentUser);
  assert.deepEqual(writes, []);
  assert.equal(JSON.stringify(legacy), original);
  fail = true;
  await assert.rejects(ctx.ensureStartupProfile(auth.currentUser), /offline/);
  assert.deepEqual(writes, [], 'Failed reads cannot create/reset an account');
  fail = false; exists = false;
  await ctx.ensureStartupProfile(auth.currentUser);
  assert.deepEqual(writes, ['persisted-production-uid']);
}

async function authFailure() {
  let reject, observers = 0;
  const auth = { currentUser: null, _initializationPromise: new Promise((_, r) => { reject = r; }) };
  const ctx = vm.createContext({ auth, console: { warn() {} }, setAudience() {}, prepareUpdateSignIn: async () => {},
    onAuthStateChanged: () => { observers++; },
  });
  vm.runInContext(source('lib/account-age.js').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), ctx);
  reject(Error('storage unavailable')); await flush();
  assert.equal(ctx.getAccountAge().status, 'error');
  assert.equal(observers, 0, 'Do not register Firebase listeners on a rejected restoration promise');
  await ctx.refreshAccountAge();
  assert.equal(ctx.getAccountAge().status, 'error', 'Retry cannot mistake failed restoration for a signed-out account');
}

async function profileWrites() {
  const store = source('lib/user-store.js');
  const writeSource = store.slice(store.indexOf('async function writeUserProfileWithRetry'), store.indexOf('export function hasUsername'));
  const saved = { totalXP: 54321, level: 42, quizStats: { correctAnswers: 100 }, settings: { sound: false } };
  let offline = false;
  const ctx = vm.createContext({ db: {}, isPermissionDeniedError: () => false,
    runTransaction: async (_, fn) => {
      if (offline) throw Error('offline');
      return fn({ get: async () => ({ exists: () => true }), set: (_, patch) => Object.assign(saved, patch) });
    },
    setDoc: () => { throw Error('Startup must not queue a write while offline'); },
  });
  vm.runInContext(writeSource, ctx);
  await ctx.writeUserProfileWithRetry({}, 'user', { totalXP: 0, level: 1, quizStats: { correctAnswers: 0 }, emailVerified: true });
  assert.equal(saved.totalXP, 54321); assert.equal(saved.quizStats.correctAnswers, 100);
  await ctx.writeUserProfileWithRetry({}, 'user', { lastLoginAt: 123 });
  assert.equal(saved.lastLoginAt, 123); assert.equal(saved.settings.sound, false);
  offline = true;
  await assert.rejects(ctx.writeUserProfileWithRetry({}, 'user', { lastLoginAt: 456 }), /offline/);
  assert.equal(saved.lastLoginAt, 123);
}

(async () => {
  await splashAndErrors(); await upgrade(); await authFailure(); await profileWrites();
  console.log('PASS: splash handoff for all startup states, render/module error recovery, persisted legacy account preservation, failed reads and auth initialization rejection');
})().catch(error => { console.error(error); process.exitCode = 1; });
