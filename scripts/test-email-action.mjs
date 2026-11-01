import assert from 'node:assert/strict';
import { verifyEmailAction } from '../hosting/email-action/verification.mjs';

let applied = 0;
const auth = {};
const params = new URLSearchParams('mode=verifyEmail&oobCode=test-code');
const applyActionCode = async (receivedAuth, code) => {
  assert.equal(receivedAuth, auth);
  assert.equal(code, 'test-code');
  applied += 1;
};
assert.deepEqual(await verifyEmailAction({ params, auth, applyActionCode }), { state: 'success' });
assert.equal(applied, 1);
for (const query of ['', 'mode=verifyEmail', 'mode=resetPassword&oobCode=test-code', 'mode=success&oobCode=test-code']) {
  assert.deepEqual(await verifyEmailAction({ params: new URLSearchParams(query), auth, applyActionCode }), { state: 'invalid' });
}
assert.equal(applied, 1, 'Invalid parameters never apply a code or claim success');
for (const code of ['auth/expired-action-code', 'auth/invalid-action-code', 'auth/user-disabled']) {
  assert.deepEqual(await verifyEmailAction({ params, auth, applyActionCode: async () => { throw { code }; } }), { state: 'invalid' });
}
assert.deepEqual(await verifyEmailAction({ params, auth, applyActionCode: async () => { throw { code: 'auth/network-request-failed' }; } }), { state: 'offline' });
console.log('Hosted verification: valid, missing, wrong-mode, expired, reused, disabled and network-failure cases passed.');
