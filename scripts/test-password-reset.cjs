const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');

const code = babel.transformSync(fs.readFileSync('lib/password-reset.js', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [() => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })],
}).code;

let calls = [], failure;
const auth = {};
const context = vm.createContext({ sendPasswordResetEmail: async (...args) => {
  calls.push(args);
  if (failure) throw { code: failure };
} });
vm.runInContext(code, context);

(async () => {
  const request = context.requestPasswordReset;
  for (const email of ['', '   ', 'no-at-sign', 'name@', 'name @example.com']) {
    await assert.rejects(request(auth, email), /valid email/);
  }
  assert.equal(calls.length, 0, 'Invalid addresses must not send email');
  await request(auth, ' player@example.com ');
  assert.deepEqual(calls[0], [auth, 'player@example.com']);
  failure = 'auth/user-not-found';
  assert.equal(await request(auth, 'missing@example.com'), undefined, 'Do not reveal account existence');
  for (const [code, message] of [
    ['auth/network-request-failed', /connection/],
    ['auth/too-many-requests', /Too many attempts/],
    ['auth/invalid-email', /valid email/],
    ['auth/internal-error', /Could not send/],
  ]) {
    failure = code;
    await assert.rejects(request(auth, 'player@example.com'), message);
  }
  failure = undefined;
  await request(auth, 'player@example.com');
  console.log('Password reset: validation, trimming, Firebase request, account privacy, errors and retry passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
