const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/google-reauthenticate.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export async function', 'async function');
async function run() {
  let result = { type: 'success', params: { code: 'fresh-code' } };
  let mismatch = false;
  const calls = [];
  let navigationActive = false;
  const user = { uid: 'existing-user', email: 'trainer@example.com' };
  const Platform = { OS: 'android' };
  class Provider { setCustomParameters() {} static credential(id, access) { return { id, access }; } }
  const context = vm.createContext({
    process: { env: { EXPO_PUBLIC_ANDROID_CLIENT_ID: 'test.apps.googleusercontent.com' } },
    Platform, Constants: {}, discovery: {}, GoogleAuthProvider: Provider,
    beginGoogleReauthNavigation: () => { navigationActive = true; return () => { navigationActive = false; }; },
    AuthSession: {
      ResponseType: { Code: 'code' }, makeRedirectUri: value => value.native,
      AuthRequest: class {
        constructor(config) { assert.equal(config.usePKCE, true); this.codeVerifier = 'verifier'; }
        async promptAsync() { assert(navigationActive); calls.push('prompt'); return result; }
      },
      exchangeCodeAsync: async config => {
        assert.equal(config.extraParams.code_verifier, 'verifier');
        assert.equal(config.code, 'fresh-code');
        calls.push('exchange'); return { idToken: 'fresh-id', accessToken: 'access' };
      },
    },
    reauthenticateWithCredential: async (existing, credential) => {
      assert.equal(existing, user); assert.equal(credential.id, 'fresh-id'); calls.push('verify');
      assert(navigationActive, 'Keep Account mounted through credential verification');
      if (mismatch) throw Object.assign(new Error('Mismatch'), { code: 'auth/user-mismatch' });
    },
    reauthenticateWithPopup: async existing => { assert.equal(existing, user); calls.push('popup'); },
  });
  vm.runInContext(source, context);
  await context.reauthenticateGoogle(user);
  assert.deepEqual(calls, ['prompt', 'exchange', 'verify']);
  assert.equal(navigationActive, false);
  for (const type of ['cancel', 'dismiss', 'error']) {
    calls.length = 0; result = { type };
    await assert.rejects(context.reauthenticateGoogle(user));
    assert.deepEqual(calls, ['prompt'], 'Cancellation/errors cannot reach credential verification');
    assert.equal(navigationActive, false, 'Canceled or failed attempts release navigation');
  }
  result = { type: 'success', params: { code: 'fresh-code' } }; mismatch = true;
  await assert.rejects(context.reauthenticateGoogle(user), { code: 'auth/user-mismatch' });
  assert.equal(navigationActive, false);
  Platform.OS = 'web'; calls.length = 0;
  await context.reauthenticateGoogle(user);
  assert.deepEqual(calls, ['popup']);
  console.log('Google reauthentication: native PKCE, existing-user verification, cancellation, mismatch and web popup passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
