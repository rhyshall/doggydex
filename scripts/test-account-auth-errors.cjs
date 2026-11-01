const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/account-auth-errors.js', 'utf8').replace('export function', 'function'), context);
const { accountAuthMessage } = context;
const fallback = 'Could not delete your account.';
const message = (code, verifyingPassword = false) => accountAuthMessage({ code }, fallback, { verifyingPassword });

assert.match(message('auth/wrong-password', true), /password is incorrect/);
assert.equal(message('auth/wrong-password'), fallback, 'later deletion failures must not blame the entered password');
assert.doesNotMatch(message('auth/invalid-credential', true), /password is incorrect/, 'generic credential rejection does not prove a wrong password');
assert.match(message('auth/invalid-credential'), /Sign in again/);
assert.match(message('auth/user-mismatch', true), /account has changed/);
assert.match(message('auth/network-request-failed', true), /connection/);
assert.match(message('auth/too-many-requests', true), /Too many attempts/);
assert.equal(message('permission-denied'), fallback);
assert.match(message('functions/not-found'), /temporarily unavailable/);
assert.match(message('functions/unavailable'), /connection/);
assert.match(message('functions/unauthenticated'), /Sign in again/);
assert.match(message('functions/failed-precondition'), /verify your sign-in/);
assert.equal(accountAuthMessage(null, fallback), fallback);
console.log('Account auth error tests passed: verification versus deletion, ambiguous credentials, session mismatch, network and rate limiting.');
