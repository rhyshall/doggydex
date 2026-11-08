const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, sendEmailVerification, applyActionCode, reload, signOut } = require('firebase/auth');
(async () => {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  assert(host && /^(127\.0\.0\.1|localhost):\d+$/.test(host), 'Requires a local Auth emulator');
  const projectId = 'demo-doggydex-verification';
  const app = initializeApp({ projectId, apiKey: 'test-only' });
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://' + host, { disableWarnings: true });
  try {
    const email = 'verification-' + randomUUID() + '@example.test';
    const { user } = await createUserWithEmailAndPassword(auth, email, randomUUID());
    assert.equal(user.emailVerified, false);
    await sendEmailVerification(user);
    const response = await fetch('http://' + host + '/emulator/v1/projects/' + projectId + '/oobCodes');
    assert.equal(response.status, 200);
    const code = (await response.json()).oobCodes.find(item => item.email === email && item.requestType === 'VERIFY_EMAIL');
    assert(code, 'Firebase generated an actual verification action');
    const { verifyEmailAction } = await import('../hosting/email-action/verification.mjs');
    assert.equal((await verifyEmailAction({ params: new URLSearchParams({ mode: 'verifyEmail', oobCode: code.oobCode }), auth, applyActionCode })).state, 'success');
    await reload(user); assert.equal(user.emailVerified, true);
    assert.equal((await user.getIdTokenResult(true)).claims.email_verified, true);
    await signOut(auth); assert.equal(auth.currentUser, null);
    console.log('PASS: real Firebase SDK against local Auth emulator: account creation, verification email action, hosted-link code application, reload emailVerified, refreshed verified token and sign-out. No production email sent.');
  } finally { await deleteApp(app); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
