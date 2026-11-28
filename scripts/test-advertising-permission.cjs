const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let account = { uid: 'teen', audience: 'teen' }, url = 'https://region.example/region', fail = false, fetched = 0;
let changeDuringFetch = false, calls = [];
const context = vm.createContext({
  process: { env: {} }, AbortController, setTimeout, clearTimeout,
  db: {}, functions: {}, doc: () => ({}), getDocFromServer: async () => ({ data: () => ({ version: 1, enabled: true }) }),
  getAccountAge: () => account, isAccountAgeVerified: uid => uid === account.uid,
  resolveAdvertisingPolicy: (current, permission) => current.audience === 'adult' ? current : permission || null,
  httpsCallable: (_, name) => async () => {
    calls.push(name);
    if (fail) throw Error('unavailable');
    return { data: name === 'getAdvertisingRegionChallenge' ? { challenge: 'signed', regionServiceUrl: url } : { allowed: true } };
  },
  fetch: async endpoint => { assert.equal(endpoint, url); fetched++; if (changeDuringFetch) account = { uid: 'other', audience: 'teen' }; return { ok: true, json: async () => ({ proof: 'proof' }) }; },
});
vm.runInContext(fs.readFileSync('lib/advertising-permission.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), context);
(async () => {
  assert.equal((await context.loadAdvertisingPolicy()).allowed, true, 'Server-configured endpoint works without build environment');
  assert.equal(fetched, 1);
  url = ''; assert.equal(await context.loadAdvertisingPolicy(), null);
  url = 'http://region.example/region'; assert.equal(await context.loadAdvertisingPolicy(), null);
  assert.equal(fetched, 1, 'Missing/insecure URL never receives a challenge');
  url = 'https://region.example/region'; fail = true;
  assert.equal(await context.loadAdvertisingPolicy(), null, 'Deployment/network failures disable teen ads');
  fail = false; changeDuringFetch = true;
  assert.equal(await context.loadAdvertisingPolicy(), null, 'Account switch rejects in-flight proof');
  changeDuringFetch = false; account = { uid: 'adult', audience: 'adult' }; calls = [];
  assert.equal((await context.loadAdvertisingPolicy()).audience, 'adult');
  assert.equal(calls.length, 0, 'Adults do not use regional service');
  account = { uid: 'teen', audience: 'teen' };
  await context.setTeenAdvertisingChoice(false); calls = [];
  assert.equal(await context.loadAdvertisingPolicy(), null);
  assert.equal(calls.length, 0, 'Withdrawal immediately prevents regional/ad checks');
  console.log('PASS: runtime endpoint, absent/insecure configuration, network failure, account switch, adult independence and withdrawal');
})().catch(error => { console.error(error); process.exitCode = 1; });
