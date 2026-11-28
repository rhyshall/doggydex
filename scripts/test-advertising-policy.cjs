const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/advertising-policy.js', 'utf8').replace(/export /g, ''), context);
const resolve = context.resolveAdvertisingPolicy;
const now = 1000000, teen = { uid: 'teen', audience: 'teen', status: 'ready' };
const permission = { version: 1, uid: 'teen', mode: 'restricted', regionalReviewApproved: true,
  restrictedProcessingPermitted: true, locationSource: 'trusted-region-service', region: 'CA-ON', checkedAt: now, expiresAt: now + 300000 };
assert.equal(resolve(teen, permission, now).audience, 'teen');
assert.equal(resolve({ ...teen, audience: 'adult' }, undefined, now).audience, 'adult');
for (const audience of ['unknown', 'under13', null]) assert.equal(resolve({ ...teen, audience }, permission, now), null);
for (const value of [undefined, {}, { ...permission, uid: 'other' }, { ...permission, mode: 'personalized' },
  { ...permission, locationSource: 'device-locale' }, { ...permission, regionalReviewApproved: false },
  { ...permission, restrictedProcessingPermitted: false }, { ...permission, region: '' },
  { ...permission, checkedAt: now + 1 }, { ...permission, expiresAt: now },
  { ...permission, expiresAt: now + 300001 }, { ...permission, expiresAt: Infinity },
  { ...permission, version: 2 }]) assert.equal(resolve(teen, value, now), null);
assert.equal(resolve(teen, permission, now + 300001), null);
assert.equal(resolve({ ...teen, status: 'loading' }, permission, now), null);
const options = context.advertisingRequestOptions(resolve(teen, permission, now));
assert.equal(options.requestNonPersonalizedAdsOnly, true);
console.log('PASS: restricted teen permission, unknown regions, account binding, expiry, malformed grants and NPA enforcement');
