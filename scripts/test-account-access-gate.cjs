const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const code = babel.transformSync(fs.readFileSync('components/account-access-gate.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
}).code;
function harness(initial, emailRequired = false, reducedMotion = false) {
  let age = initial, observer, cursor = 0, pending = [], mounted = 0, failure = false;
  const slots = [], writes = [];
  const auth = { currentUser: initial.uid ? { uid: initial.uid } : null };
  const Stack = { Screen: 'Screen', Protected: 'Protected' };
  const context = vm.createContext({
    useReducedMotion: () => reducedMotion, renderRouteTransition: () => null,
    React: { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) },
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useEffect: (effect, deps) => { const i = cursor++; if (!slots[i] || deps.some((d, n) => d !== slots[i].deps[n])) { slots[i]?.cleanup?.(); slots[i] = { deps }; pending.push(() => { slots[i].cleanup = effect(); }); } },
    console, Stack, ActivityIndicator: 'Spinner', View: 'View', AgeEligibilityGate: 'AgeGate', StartupError: 'StartupError', AppBackground: 'AppBackground',
    getAccountAge: () => age, subscribeAccountAge: fn => { observer = fn; return () => {}; },
    auth, ensureStartupProfile: async user => { if (failure) throw Error('offline'); writes.push(user.uid); }, requiresEmailVerification: () => emailRequired,
  });
  vm.runInContext(code, context);
  const render = () => { cursor = 0; return context.AccountAccessGate({ children: () => { mounted++; return 'gameplay'; } }); };
  const settle = async () => { for (const effect of pending.splice(0)) effect(); await new Promise(resolve => setImmediate(resolve)); return render(); };
  return { auth, render, settle, writes, Stack, fail(value) { failure = value; }, get mounted() { return mounted; }, change(next) { age = next; auth.currentUser = next.uid ? { uid: next.uid } : null; observer(next); } };
}
(async () => {
  for (const status of ['loading', 'ask', 'blocked', 'error']) {
    const h = harness({ status, uid: 'player' });
    assert.equal(h.render().type, 'AgeGate'); await h.settle();
    assert.equal(h.writes.length, 0); assert.equal(h.mounted, 0);
  }
  const signedOut = harness({ status: 'signed-out', uid: null });
  signedOut.auth.currentUser = { uid: 'new-account' };
  assert.equal(signedOut.render().type, 'AgeGate', 'A stale signed-out snapshot cannot restore sign-in after signup');
  signedOut.auth.currentUser = null;
  const signedOutTree = signedOut.render();
  assert.equal(signedOutTree.type, 'AppBackground');
  const authTree = signedOutTree.children[0];
  assert.equal(authTree.type, signedOut.Stack);
  assert.equal(authTree.props.screenOptions.contentStyle.backgroundColor, 'transparent');
  assert.equal(harness({ status: 'signed-out' }, false, true).render().children[0].props.screenOptions.animation, 'none', 'Reduced motion disables route fades');
  assert.equal(authTree.children[1].props.guard, false, 'All gameplay routes unavailable before sign-in');
  await signedOut.settle(); assert.equal(signedOut.writes.length, 0);
  const restored = harness({ status: 'ask', uid: 'returning' });
  restored.auth.currentUser.email = 'returning@example.test';
  assert.equal(restored.render().props.accountLabel, 'returning@example.test');
  restored.auth.currentUser = null;
  assert.equal(restored.render().props.status, 'loading', 'Stale age state must not request DOB before authentication');
  const unresolved = harness({ status: 'ask', uid: null });
  assert.equal(unresolved.render().props.status, 'loading');
  const h = harness({ status: 'ready', uid: 'existing', audience: 'teen' });
  assert.notEqual(h.render(), 'gameplay', 'Wait for preserved profile initialization');
  assert.equal(await h.settle(), 'gameplay'); assert.deepEqual(h.writes, ['existing']);
  h.change({ status: 'signed-out' });
  const signedOutAgain = h.render().children[0];
  assert.equal(signedOutAgain.props.initialRouteName, 'welcome', 'Sign-out opens the public chooser');
  assert.equal(signedOutAgain.props.screenOptions.animation, 'none', 'Chooser stays visible through the Google browser handoff');
  assert.equal(signedOutAgain.children[0].children[0].props.name, 'welcome', 'Chooser is the first available route');
  assert.equal(signedOutAgain.children[1].props.guard, false, 'Sign-out removes every authenticated history entry');
  assert(signedOutAgain.children[0].children.some(screen => screen.props.name === 'login'));
  await h.settle();
  h.change({ status: 'ready', uid: 'existing', audience: 'teen' });
  h.render();
  assert.equal(await h.settle(), 'gameplay', 'Same account can sign back in');
  h.change({ status: 'ask', uid: 'other' });
  assert.equal(h.render().type, 'AgeGate'); await h.settle();
  assert.deepEqual(h.writes, ['existing', 'existing'], 'Account switch cannot initialize an unverified profile');
  const password = harness({ status: 'ready', uid: 'password' }, true);
  password.render(); assert.equal(await password.settle(), 'gameplay');
  assert.equal(password.writes.length, 0, 'Password profile setup still waits for email verification');
  const retry = harness({ status: 'ready', uid: 'existing' });
  retry.fail(true); retry.render();
  const failed = await retry.settle();
  assert.equal(failed.type, 'StartupError');
  retry.fail(false); failed.props.retry(); retry.render();
  assert.equal(await retry.settle(), 'gameplay', 'Profile retry reruns profile initialization without repeating DOB verification');
  console.log('PASS: auth-only navigation, no providers/profile writes before age verification, account switch and email verification ordering');
})().catch(error => { console.error(error); process.exitCode = 1; });
