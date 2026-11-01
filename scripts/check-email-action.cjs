const assert = require('node:assert/strict');

(async () => {
  const origin = 'https://doggydex-f83a1.web.app';
  const page = await fetch(`${origin}/email-action?mode=resetPassword`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /id="confirm-password"/);
  for (const asset of ['/page.mjs', '/password-reset.mjs', '/verification.mjs', '/page.css', '/theme.css', '/assets/doggydex.png', '/__/firebase/init.json']) {
    const response = await fetch(origin + asset);
    assert.equal(response.status, 200, asset);
  }
  console.log('Live reset page and all required assets verified.');
  const cliAuth = require('firebase-tools/lib/auth');
  const account = cliAuth.getGlobalDefaultAccount();
  if (!account) throw Error('No Firebase CLI account');
  const token = (await cliAuth.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/firebase'])).access_token;
  const response = await fetch('https://identitytoolkit.googleapis.com/admin/v2/projects/doggydex-f83a1/config', { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw Error(`Read config failed: ${response.status}`);
  const config = await response.json();
  const current = config.notification?.sendEmail?.callbackUri;
  console.log('Email action URL:', current || '(default)');
  if (process.argv.includes('--diagnose')) {
    console.log('Email configuration diagnostics:', JSON.stringify({
      authorizedDomains: config.authorizedDomains,
      subtype: config.subtype,
      passwordPolicyConfig: config.passwordPolicyConfig,
      emailMethod: config.notification?.sendEmail?.method,
      dnsInfo: config.notification?.sendEmail?.dnsInfo,
      multiTenant: config.multiTenant,
    }, null, 2));
  }
  if (process.argv.includes('--configure') && current !== `${origin}/email-action`) {
    assert.equal(current, 'https://doggydex-f83a1.firebaseapp.com/__/auth/action', 'Unexpected action URL; inspect before changing');
    const endpoint = 'https://identitytoolkit.googleapis.com/admin/v2/projects/doggydex-f83a1/config';
    const update = await fetch(`${endpoint}?updateMask=notification.sendEmail.callbackUri`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ notification: { sendEmail: { callbackUri: `${origin}/email-action` } } }),
    });
    if (!update.ok) {
      const failure = await update.json();
      throw Error(`Email action URL update failed: ${update.status} ${failure.error?.message || ''}`);
    }
    const after = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(after.status, 200);
    assert.equal((await after.json()).notification?.sendEmail?.callbackUri, `${origin}/email-action`);
    console.log('Email action URL configured and verified.');
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
