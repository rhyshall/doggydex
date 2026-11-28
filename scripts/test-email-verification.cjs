const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');

const code = babel.transformSync(fs.readFileSync('lib/email-verification.js', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [() => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })],
}).code;
let now = 100000, sent = 0, fail = false;
const service = vm.createContext({ Date: { now: () => now }, sendEmailVerification: async () => { sent++; if (fail) throw Error('offline'); } });
vm.runInContext(code, service);
const { requiresEmailVerification, requestVerificationEmail } = service;
const passwordUser = { uid: 'new-player', emailVerified: false, providerData: [{ providerId: 'password' }] };

function callback(file, name) {
  const source = fs.readFileSync(file, 'utf8');
  let found;
  babel.transformSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] }, plugins: [() => ({ visitor: {
    VariableDeclarator(path) {
      if (path.node.id.name === name) {
        const fn = path.node.init.arguments[0];
        found = source.slice(fn.start, fn.end);
      }
    },
  } })] });
  assert.ok(found, name);
  return found;
}

function testVerificationListeners() {
  const source = fs.readFileSync('app/verify-email.jsx', 'utf8');
  let effect;
  babel.transformSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] }, plugins: [() => ({ visitor: {
    CallExpression(path) {
      if (path.node.callee.name !== 'useEffect') return;
      const fn = path.node.arguments[0];
      const text = source.slice(fn.start, fn.end);
      if (text.includes('AppState.addEventListener')) effect = text;
    },
  } })] });
  assert.ok(effect);
  for (const platform of ['ios', 'android', 'web', 'ssr']) {
    let resume, focus, checks = 0, cleaned = 0;
    const browser = platform === 'web' ? {
      addEventListener: (event, fn) => { assert.equal(event, 'focus'); focus = fn; },
      removeEventListener: (event, fn) => { assert.equal(event, 'focus'); assert.equal(fn, focus); cleaned++; },
    } : {};
    const context = vm.createContext({
      Platform: { OS: platform === 'ssr' ? 'web' : platform },
      ...(platform === 'ssr' ? {} : { window: browser }),
      mounted: { current: false }, auth: {}, finishSignInTransition() {},
      onAuthStateChanged: () => () => { cleaned++; },
      AppState: { addEventListener: (event, fn) => { resume = fn; return { remove: () => { cleaned++; } }; } },
      check: () => { checks++; },
    });
    const cleanup = vm.runInContext(`(${effect})()`, context);
    resume('background'); assert.equal(checks, 0);
    resume('active'); assert.equal(checks, 1, `${platform} must retain resume verification`);
    if (platform === 'web') { focus(); assert.equal(checks, 2); }
    cleanup();
    assert.equal(cleaned, platform === 'web' ? 3 : 2);
    assert.equal(context.mounted.current, false);
  }
}

(async () => {
  testVerificationListeners();
  assert.equal(requiresEmailVerification(null), false);
  assert.equal(requiresEmailVerification(passwordUser), true);
  assert.equal(requiresEmailVerification({ ...passwordUser, emailVerified: true }), false);
  assert.equal(requiresEmailVerification({ ...passwordUser, providerData: [{ providerId: 'google.com' }] }), false);
  assert.equal(requiresEmailVerification({ ...passwordUser, providerData: [] }), false);
  await Promise.all([requestVerificationEmail(passwordUser), requestVerificationEmail(passwordUser)]);
  assert.equal(sent, 1, 'concurrent signup/verification mounts send only one email');
  await requestVerificationEmail(passwordUser);
  assert.equal(sent, 1, 'resend cooldown survives screen remount');
  now += 60001;
  fail = true;
  await assert.rejects(requestVerificationEmail(passwordUser));
  fail = false;
  await requestVerificationEmail(passwordUser);
  assert.equal(sent, 3, 'failed send can be retried');
  await requestVerificationEmail({ ...passwordUser, emailVerified: true });
  assert.equal(sent, 3, 'verified users receive no verification emails');

  let profiles = 0, tokenRefreshes = 0, verifiedOnServer = false, notice = '';
  const routes = [];
  const user = { ...passwordUser, getIdToken: async force => { assert.equal(force, true); tokenRefreshes++; } };
  const context = vm.createContext({
    auth: { currentUser: user }, requiresEmailVerification, isAccountAgeVerified: () => true,
    mounted: { current: true }, checkingRef: { current: false }, navigatingRef: { current: false },
    setDestination: destination => { context.destination = destination; },
    routingUserUidRef: { current: null }, routeAttemptIdRef: { current: 0 },
    router: { replace: path => routes.push(path) },
    upsertUserProfile: async () => { profiles++; }, getUserProfileUsername: async () => '', hasUsername: value => Boolean(value),
    setBusy() {}, setIsRoutingAuthenticatedUser() {}, finishSignInTransition() {},
    setNotice: value => { notice = value; },
    reload: async currentUser => { currentUser.emailVerified = verifiedOnServer; },
  });
  vm.runInContext(`routeSignedInUser = ${callback('components/auth-gate-screen.jsx', 'routeSignedInUser')}`, context);
  await context.routeSignedInUser(user);
  assert.deepEqual(routes, [], 'Root auth protection owns verification entry; no stale replace is queued');
  assert.equal(profiles, 0, 'signup cannot create a gameplay profile before verification');
  routes.length = 0;
  vm.runInContext(`continueAfterVerification = ${callback('app/verify-email.jsx', 'continueAfterVerification')}`, context);
  vm.runInContext(`check = ${callback('app/verify-email.jsx', 'check')}`, context);
  await context.check(true);
  assert.match(notice, /not verified/);
  assert.equal(profiles, 0);
  assert.equal(routes.length, 0, 'tapping verified must not bypass the server check');
  verifiedOnServer = true;
  await context.check(true);
  assert.equal(tokenRefreshes, 1);
  assert.equal(profiles, 1);
  assert.deepEqual(routes, [], 'Do not replace before the destination is registered');
  assert.equal(context.destination.href, '/username-setup');
  context.auth.currentUser = { uid: 'another-account' };
  routes.length = 0;
  await context.continueAfterVerification(user);
  assert.equal(profiles, 1, 'stale verification cannot create another account profile');
  assert.equal(routes.length, 0);
  console.log('Email verification passed: password-only gate, verified/Google exemptions, send deduplication, resend cooldown, failure retry, server reload, token refresh, username routing and account isolation.');
})().catch(error => { console.error(error); process.exitCode = 1; });
