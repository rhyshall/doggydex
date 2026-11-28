const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('components/auth-gate-screen.jsx', 'utf8');
const start = source.indexOf('  const routeSignedInUser = useCallback(');
const end = source.indexOf('  }, [router]);', start) + '  }, [router]);'.length;
const state = {
  auth: { currentUser: { uid: 'new-account' } }, router: {}, useCallback: fn => fn,
  checkedAuth: true, isRoutingAuthenticatedUser: false, isAuthPending: false, isGooglePending: false,
  setIsRoutingAuthenticatedUser: value => { state.isRoutingAuthenticatedUser = value; },
  isAccountAgeVerified: () => false, finishSignInTransition() {},
  setSignInError() {}, getNormalizedCreateCredentials: () => ({ normalizedEmail: 'test@example.test', password: 'password' }),
  setIsAuthPending: value => { state.isAuthPending = value; }, beginSignInTransition() {},
  createUserWithEmailAndPassword: async () => ({ user: state.auth.currentUser }),
  beginNewAccountAgeVerification: user => { assert.equal(user.uid, 'new-account'); state.ageScreen = 'ask'; },
  getEmailAuthErrorMessage: () => 'Could not create account',
};
const context = vm.createContext(state);
vm.runInContext(source.slice(start, end), context);
const handlerStart = source.indexOf('  async function handleEmailCreateAccount()');
const handlerEnd = source.indexOf('  async function handleEmailAction()', handlerStart);
vm.runInContext(source.slice(handlerStart, handlerEnd), context);
const splash = source.match(/if \((!checkedAuth \|\| isRoutingAuthenticatedUser.*?)\) \{/)[1];
(async () => {
  await context.handleEmailCreateAccount();
  assert.equal(state.isAuthPending, false, 'The create-account request has finished');
  assert.equal(state.ageScreen, 'ask', 'Successful signup hands directly to the DOB form');
  state.auth.currentUser = null;
  await vm.runInContext('routeSignedInUser(null)', context);
  assert.equal(vm.runInNewContext(splash, state), false, 'Signing out releases the loading state');
  state.createUserWithEmailAndPassword = async () => { throw Error('offline'); };
  await context.handleEmailCreateAccount();
  assert.equal(vm.runInNewContext(splash, state), false, 'Failed account creation restores the form');
  console.log('PASS: successful signup stays loading until age verification; sign-out and failed signup restore the form.');
})().catch(error => { console.error(error); process.exitCode = 1; });
