const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('components/auth-gate-screen.jsx', 'utf8');
const start = source.indexOf('  async function handleGoogleSignIn()');
const end = source.indexOf('\n  }', start) + 4;
let prompts = 0, releases = 0, resolvePrompt, pending = false, googlePending = false;
const context = vm.createContext({ console, Platform: { OS: 'android' },
  googlePendingRef: { current: false }, googleNavigationRelease: { current: null }, isAuthPending: false, isResetPending: false,
  request: { redirectUri: 'test:/callback', state: 'protected-state' },
  setSignInError() {}, setIsAuthPending: value => { pending = value; }, setIsGooglePending: value => { googlePending = value; },
  beginSignInTransition() {}, finishSignInTransition() {}, appendAuthGateDebugLog() {},
  GOOGLE_ANDROID_CLIENT_ID: 'android', GOOGLE_EXPO_CLIENT_ID: '', GOOGLE_WEB_CLIENT_ID: 'web', GOOGLE_IOS_CLIENT_ID: '',
  beginGoogleSignInNavigation: (uri, state) => { assert.equal(state, 'protected-state'); return () => releases++; },
  promptAsync: () => { prompts++; return new Promise(resolve => { resolvePrompt = resolve; }); },
});
vm.runInContext(source.slice(start, end), context);
(async () => {
  const first = context.handleGoogleSignIn();
  await context.handleGoogleSignIn();
  assert.equal(prompts, 1, 'Rapid repeated taps open one Google request');
  assert(pending && googlePending);
  const splashCondition = source.match(/if \((!checkedAuth \|\| isRoutingAuthenticatedUser.*?)\) \{/)[1];
  assert.equal(vm.runInNewContext(splashCondition, { checkedAuth: true, isRoutingAuthenticatedUser: false, isAuthPending: true, isGooglePending: true }), false, 'Pending Google keeps the form mounted');
  resolvePrompt({ type: 'cancel' }); await first;
  assert(!pending && !googlePending); assert.equal(releases, 1);
  const retry = context.handleGoogleSignIn(); assert.equal(prompts, 2);
  resolvePrompt({ type: 'success' }); await retry;
  assert(pending && googlePending, 'Successful browser return stays pending during credential exchange');
  assert.equal(releases, 1, 'Callback remains owned until exchange completes');

  let exchanges = 0;
  Object.assign(context, { response: { type: 'success', authentication: { idToken: 'test-token' } },
    googleExchangeRef: { current: null }, isCancelled: false,
    GoogleAuthProvider: { credential: () => ({}) }, signInWithCredential: async () => { exchanges++; },
    auth: {}, routeSignedInUser() {},
  });
  const exchangeStart = source.indexOf('    async function finishGoogleAuth()');
  const exchangeEnd = source.indexOf('\n    finishGoogleAuth();', exchangeStart);
  vm.runInContext(source.slice(exchangeStart, exchangeEnd), context);
  await Promise.all([context.finishGoogleAuth(), context.finishGoogleAuth()]);
  assert.equal(exchanges, 1, 'Effect replay shares one credential exchange');
  assert(!pending && !googlePending);
  console.log('PASS: stable form, one request per tap sequence, cancel/retry, callback ownership and deduplicated credential exchange.');
})().catch(error => { console.error(error); process.exitCode = 1; });
