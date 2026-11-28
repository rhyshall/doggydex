const assert = require('node:assert/strict');
const { regionPolicy, sign, verify, createRegionalAdvertising } = require('../functions/regional-advertising');
const config = require('../functions/config/advertising-regions.json');
const now = Date.parse('2026-11-25T12:00:00Z'), secret = 'test-only-secret-'.repeat(4);
for (const [country, regions] of [['CA', ['ON', 'BC', 'AB', 'YT']], ['US', ['CA', 'NY', 'CT']]]) {
  for (const region of regions) assert.equal(regionPolicy(country, region, now).region, `${country}-${region}`);
}
for (const pair of [['CA', 'QC'], ['CA', ''], ['US', 'TX'], ['US', ''], ['FR', 'IDF'], ['XX', 'ON']]) assert.equal(regionPolicy(...pair, now), null);
assert.equal(regionPolicy('CA', 'ON', Date.parse('2027-03-01')), null, 'Expired review fails closed');
const next = structuredClone(config); next.countries.GB = { enabled: true, mode: 'restricted', requireAffirmativeChoice: true, subdivisions: ['ENG'] };
assert.equal(regionPolicy('GB', 'ENG', now, next).region, 'GB-ENG', 'New jurisdiction requires only explicit policy configuration');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const docs = new Map([['ageEligibility/teen', { eligible: true, version: 1, audience: 'teen' }], ['users/teen', { username: 'Existing', totalXP: 123 }]]);
const db = { doc: path => path, runTransaction: async fn => fn({
  get: async path => ({ exists: docs.has(path), data: () => docs.get(path) }),
  set: (path, value) => docs.set(path, value), delete: path => docs.delete(path),
}) };
let time = now;
const service = createRegionalAdvertising({ db, HttpsError, secret: () => secret, now: () => time });
const context = { auth: { uid: 'teen' } };
async function main() {
  await assert.rejects(service.challenge({}, {}), { code: 'unauthenticated' });
  assert.equal((await service.challenge({}, context)).allowed, false, 'No implicit consent');
  await assert.rejects(service.setChoice({ accountUid: 'other', enabled: true, version: 1 }, context));
  await service.setChoice({ accountUid: 'teen', enabled: true, version: 1 }, context);
  const { challenge } = await service.challenge({}, context);
  const token = verify(challenge, secret, 'region-challenge', now);
  assert(token && !JSON.stringify(token).includes('teen'), 'Only pseudonymous subject sent to edge');
  const proof = sign({ ...token, type: 'region-proof', country: 'CA', subdivision: 'ON' }, secret);
  const granted = await service.permission({ proof, country: 'US', subdivision: 'TX' }, context);
  assert.equal(granted.region, 'CA-ON', 'Client region fields are ignored');
  assert.equal(granted.expiresAt, token.exp);
  assert.deepEqual(docs.get('users/teen'), { username: 'Existing', totalXP: 123 });
  assert(!JSON.stringify(docs.get('advertisingEligibility/teen')).includes(proof));
  assert.equal((await service.permission({ proof: proof + 'tampered' }, context)).allowed, false);
  assert.equal(docs.has('advertisingEligibility/teen'), false, 'Invalid proof removes old grant');
  for (const [country, subdivision] of [['CA', 'QC'], ['US', 'TX'], ['GB', 'ENG']]) {
    assert.equal((await service.permission({ proof: sign({ ...token, type: 'region-proof', country, subdivision }, secret) }, context)).allowed, false);
  }
  const other = { auth: { uid: 'other' } };
  assert.equal((await service.permission({ proof }, other)).allowed, false, 'Proof cannot transfer accounts');
  await service.setChoice({ accountUid: 'teen', enabled: false, version: 1 }, context);
  assert.equal((await service.permission({ proof }, context)).allowed, false, 'Withdrawal overrides valid proof');
  await service.setChoice({ accountUid: 'teen', enabled: true, version: 1 }, context);
  time += 60001;
  assert.equal((await service.permission({ proof }, context)).allowed, false, 'Replay cannot extend expiry');
  time = now;
  const worker = (await import('../services/advertising-region/worker.mjs')).default;
  function request(cf, token = challenge, spoofHeaders = {}) {
    const req = new Request('https://region.example/region', { method: 'POST', headers: spoofHeaders, body: JSON.stringify({ challenge: token }) });
    Object.defineProperty(req, 'cf', { value: cf });
    return req;
  }
  // Use real time for the Worker clock while keeping server scenarios deterministic.
  const current = { ...token, iat: Date.now(), exp: Date.now() + 60000 };
  const currentChallenge = sign(current, secret);
  const edgeEnv = { REGION_SIGNING_SECRET: secret, REGION_RATE_LIMITER: { limit: async () => ({ success: true }) } };
  const edge = await worker.fetch(request({ country: 'US', regionCode: 'NY' }, currentChallenge), edgeEnv);
  const edgeProof = verify((await edge.json()).proof, secret, 'region-proof');
  assert.equal(edgeProof.subdivision, 'NY');
  const unknown = await worker.fetch(request(undefined, currentChallenge, { 'cf-ipcountry': 'CA', 'x-region': 'ON' }), edgeEnv);
  assert.equal((await unknown.json()).allowed, false, 'Spoofed headers cannot supply platform metadata');
  const tampered = await worker.fetch(request({ country: 'CA', regionCode: 'ON' }, currentChallenge + 'x'), { REGION_SIGNING_SECRET: secret });
  assert(tampered.status >= 400);
  const limited = await worker.fetch(request({ country: 'CA', regionCode: 'ON' }, currentChallenge), { ...edgeEnv, REGION_RATE_LIMITER: { limit: async () => ({ success: false }) } });
  assert.equal(limited.status, 429);
  docs.set('accountDeletionJobs/teen', {});
  assert.equal((await service.challenge({}, context)).allowed, false);
  console.log('PASS: CA/US allowlists, default deny, review expiry, optional choice, signed edge metadata, tampering, cross-account replay, withdrawal and profile preservation');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
