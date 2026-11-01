import assert from 'node:assert/strict';
import { mountPasswordReset, submitPasswordReset } from '../hosting/email-action/password-reset.mjs';

let calls = 0;
const auth = {};
const options = { auth, code: 'test-code', password: 'NewPassword123', confirmation: 'NewPassword123', confirmPasswordReset: async (receivedAuth, code, password) => {
  calls++;
  assert.equal(receivedAuth, auth);
  assert.equal(code, 'test-code');
  assert.equal(password, 'NewPassword123');
} };
for (const change of [{ password: 'short' }, { confirmation: '' }, { confirmation: 'different' }, { code: '' }]) {
  assert.ok((await submitPasswordReset({ ...options, ...change })).error);
}
assert.equal(calls, 0, 'Invalid input must never update Firebase');
assert.deepEqual(await submitPasswordReset(options), { success: true });
for (const code of ['auth/expired-action-code', 'auth/invalid-action-code', 'auth/network-request-failed', 'auth/weak-password', 'auth/too-many-requests']) {
  const result = await submitPasswordReset({ ...options, confirmPasswordReset: async () => { throw { code }; } });
  assert.ok(result.error);
  assert.ok(!result.success);
  assert.equal(result.invalid, code.includes('action-code'));
}

// Exercise the browser form with a delayed Firebase response and a reused link.
const elements = new Map();
globalThis.document = { querySelector(selector) {
  if (!elements.has(selector)) elements.set(selector, { hidden: true, value: '', dataset: {}, handlers: {}, classList: { add() {}, remove() {} }, setAttribute() {}, focus() {}, reset() {}, addEventListener(event, fn) { this.handlers[event] = fn; } });
  return elements.get(selector);
} };
const get = (id) => document.querySelector(id);
let finish;
await mountPasswordReset({ params: new URLSearchParams('mode=resetPassword&oobCode=test-code'), loadFirebase: async () => ({ auth, verifyPasswordResetCode: async () => 'player@example.com', confirmPasswordReset: () => new Promise((resolve) => { calls++; finish = resolve; }) }) });
assert.equal(get('#reset-form').hidden, false);
assert.equal(get('#return-link').href, 'dogquiz://login');
get('#new-password').value = 'NewPassword123';
get('#confirm-password').value = 'different';
await get('#reset-form').handlers.submit({ preventDefault() {} });
assert.match(get('#reset-error').textContent, /do not match/);
get('#reset-form').handlers.input();
assert.equal(get('#reset-error').textContent, '');
get('#confirm-password').value = 'NewPassword123';
const pending = get('#reset-form').handlers.submit({ preventDefault() {} });
const beforeDuplicate = calls;
await get('#reset-form').handlers.submit({ preventDefault() {} });
assert.equal(calls, beforeDuplicate);
assert.equal(get('#reset-submit').disabled, true);
assert.notEqual(get('#title').textContent, 'Password updated!');
finish();
await pending;
assert.equal(get('#title').textContent, 'Password updated!');
assert.equal(get('#reset-form').hidden, true);
await mountPasswordReset({ params: new URLSearchParams('mode=resetPassword&oobCode=used'), loadFirebase: async () => ({ verifyPasswordResetCode: async () => { throw { code: 'auth/invalid-action-code' }; } }) });
assert.equal(get('#reset-form').hidden, true);
assert.match(get('#message').textContent, /expired or already been used/);
delete globalThis.document;
console.log('Hosted password reset: confirmation, validation, expired links, errors, duplicate submits and confirmed success passed.');
