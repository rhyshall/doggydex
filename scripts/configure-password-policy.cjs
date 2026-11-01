const assert = require('node:assert/strict');

(async () => {
  const cliAuth = require('firebase-tools/lib/auth');
  const account = cliAuth.getGlobalDefaultAccount();
  if (!account) throw Error('No Firebase CLI account');
  const token = (await cliAuth.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/firebase'])).access_token;
  const endpoint = 'https://identitytoolkit.googleapis.com/admin/v2/projects/doggydex-f83a1/config';
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const response = await fetch(endpoint, { headers });
  assert.equal(response.status, 200);
  const current = (await response.json()).passwordPolicyConfig;
  console.log('Current password policy:', JSON.stringify(current || null));
  if (!process.argv.includes('--apply')) return;
  const strength = current?.passwordPolicyVersions?.[0]?.customStrengthOptions || {};
  const policy = {
    passwordPolicyEnforcementState: 'ENFORCE',
    forceUpgradeOnSignin: current?.forceUpgradeOnSignin || false,
    passwordPolicyVersions: [{ customStrengthOptions: { ...strength, minPasswordLength: Math.max(8, strength.minPasswordLength || 6) } }],
  };
  const update = await fetch(`${endpoint}?updateMask=passwordPolicyConfig`, {
    method: 'PATCH', headers, body: JSON.stringify({ passwordPolicyConfig: policy }),
  });
  if (!update.ok) {
    const error = await update.json();
    throw Error(`Password policy update failed: ${update.status} ${error.error?.message || ''}`);
  }
  const after = await fetch(endpoint, { headers });
  assert.equal(after.status, 200);
  const saved = (await after.json()).passwordPolicyConfig;
  assert.equal(saved.passwordPolicyEnforcementState, 'ENFORCE');
  assert.ok(saved.passwordPolicyVersions[0].customStrengthOptions.minPasswordLength >= 8);
  console.log('Verified live password policy:', JSON.stringify(saved));
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
