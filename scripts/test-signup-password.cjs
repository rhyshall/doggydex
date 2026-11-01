const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');

const policy = fs.readFileSync('lib/signup-password.js', 'utf8').replace(/export /g, '');
const context = vm.createContext({});
vm.runInContext(policy, context);
for (const password of ['', 'abc1234', 'abcdefg', '1234567', '       ', '!!!!!!!']) {
  assert.ok(context.getSignupPasswordError(password), 'Reject insufficient passwords');
}
for (const password of ['abcdefgh', '12345678', 'ABCDEFGH', '!!!!!!!!', '        ', 'doggy123', 'DOGGY123', 'my dog is 7 years old', ' doggy123 ', 'Doggy123!']) {
  assert.equal(context.getSignupPasswordError(password), null, 'Allow simple passwords and passphrases');
}

const source = fs.readFileSync('components/auth-gate-screen.jsx', 'utf8');
const functions = {};
babel.transformSync(source, {
  configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] },
  plugins: [() => ({ visitor: { FunctionDeclaration(path) {
    functions[path.node.id.name] = source.slice(path.node.start, path.node.end);
  } } })],
});
vm.runInContext(functions.getNormalizedCreateCredentials, context);
context.email = ' player@example.com ';
context.setSignInError = error => { context.error = error; };
context.password = context.confirmPassword = 'short1';
assert.equal(context.getNormalizedCreateCredentials(), null);
assert.match(context.error, /8 characters/);
context.password = context.confirmPassword = ' doggy123 ';
const credentials = context.getNormalizedCreateCredentials();
assert.equal(credentials.password, ' doggy123 ', 'Never trim or alter passwords');
assert.equal(credentials.normalizedEmail, 'player@example.com');
context.confirmPassword = 'doggy123';
assert.equal(context.getNormalizedCreateCredentials(), null);
assert.equal(context.error, 'Passwords do not match');

(async () => {
  context.password = 'old123';
  let signedIn = false;
  Object.assign(context, {
    auth: {}, setIsAuthPending() {}, beginSignInTransition() {}, finishSignInTransition() {},
    routeSignedInUser() {},
    signInWithEmailAndPassword: async (_auth, email, password) => {
      assert.equal(password, 'old123');
      signedIn = true;
    },
  });
  vm.runInContext(functions.handleEmailSignIn, context);
  await context.handleEmailSignIn();
  assert.ok(signedIn, 'Existing shorter passwords can still sign in');
  console.log('Signup password validation and existing-account sign-in checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
