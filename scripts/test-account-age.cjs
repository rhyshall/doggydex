const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { classifyBirthDate, createAgeEligibility } = require('../functions/age-eligibility');
const today = new Date('2026-11-25T12:00:00Z');
const adult = { year: '2000', month: '1', day: '1' };
const teen = { year: '2013', month: '11', day: '25' };
const child = { ...teen, day: '26' };
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const docs = new Map();
const db = { doc: path => path, runTransaction: async fn => fn({
  get: async path => ({ exists: docs.has(path), data: () => docs.get(path) }),
  set: (path, value) => docs.set(path, value),
}) };
const verify = createAgeEligibility({ db, stamp: () => 'timestamp', now: () => today, HttpsError });
const ctx = uid => ({ auth: { uid } });
async function backend() {
  assert.equal(classifyBirthDate(teen, today), 'teen');
  assert.equal(classifyBirthDate(child, today), 'under13');
  assert.equal(classifyBirthDate({ year: '2008', month: '11', day: '25' }, today), 'adult');
  assert.equal(classifyBirthDate({ year: '2008', month: '11', day: '26' }, today), 'teen');
  assert.equal(classifyBirthDate({ year: '2013', month: '2', day: '29' }, today), null);
  assert.equal(classifyBirthDate({ year: '2012', month: '2', day: '29' }, today), 'teen');
  assert.equal(classifyBirthDate({ year: '2027', month: '1', day: '1' }, today), null);
  await assert.rejects(verify(adult, {}), { code: 'unauthenticated' });
  await assert.rejects(verify({ ...adult, accountUid: 'previous-account' }, ctx('new')), { code: 'failed-precondition' });
  await assert.rejects(verify({ eligible: true, audience: 'adult' }, ctx('new')), { code: 'invalid-argument' });
  const profile = { username: 'Existing', totalXP: 12345, onboarding: { version: 1 } };
  docs.set('users/existing', profile);
  await verify({ ...teen, uid: 'victim', eligible: true }, ctx('existing'));
  assert.equal(docs.get('users/existing'), profile, 'Verification never touches the profile');
  assert.equal(docs.has('ageEligibility/victim'), false);
  assert.deepEqual(Object.keys(docs.get('ageEligibility/existing')).sort(), ['audience', 'eligible', 'verifiedAt', 'version']);
  await verify(adult, ctx('existing'));
  assert.equal(docs.get('ageEligibility/existing').audience, 'teen', 'Cannot promote an existing teen grant');
  assert.equal((await verify(child, ctx('child'))).eligible, false);
  assert.equal(docs.get('ageEligibility/child').eligible, false);
  assert.equal((await verify(adult, ctx('child'))).eligible, true, 'No timed retry restriction');
  docs.set('accountDeletionJobs/deleting', {});
  await assert.rejects(verify(adult, ctx('deleting')), { code: 'permission-denied' });
}
const flush = () => new Promise(resolve => setImmediate(resolve));
function clientHarness() {
  let observer, read = async () => ({ data: () => undefined });
  let call = async () => ({ data: { eligible: true } });
  const auth = { currentUser: null, _initializationPromise: Promise.resolve() }, audiences = [], reads = [];
  const context = vm.createContext({
    auth, console, db: {}, functions: {}, setAudience: value => audiences.push(value), prepareUpdateSignIn: async () => {},
    onAuthStateChanged: (_, fn) => { observer = fn; },
    doc: (_, collection, uid) => `${collection}/${uid}`,
    getDocFromServer: path => { reads.push(path); return read(path); },
    httpsCallable: () => date => call(date),
  });
  const source = fs.readFileSync('lib/account-age.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
  vm.runInContext(source, context);
  return { context, audiences, reads, auth,
    async login(uid) { await flush(); auth.currentUser = uid ? { uid } : null; observer(auth.currentUser); await flush(); },
    setRead(fn) { read = fn; }, setCall(fn) { call = fn; },
  };
}
async function client() {
  const h = clientHarness(), c = h.context;
  await h.login(null); assert.equal(c.getAccountAge().status, 'signed-out');
  await h.login('old'); assert.equal(c.getAccountAge().status, 'ask');
  c.beginNewAccountAgeVerification(h.auth.currentUser);
  assert.equal(c.getAccountAge().status, 'ask', 'New accounts go directly to DOB entry');
  const signupReads = h.reads.length;
  await h.login('old');
  assert.equal(h.reads.length, signupReads, 'A delayed auth event does not interrupt DOB entry');
  assert.equal(c.canRequestVerifiedAgeAds(), false);
  const saved = { version: 1, eligible: true, audience: 'adult' };
  h.setRead(async () => ({ data: () => saved }));
  await c.verifyAccountAge(adult);
  assert.equal(c.getAccountAge().status, 'ready');
  assert.equal(c.canRequestVerifiedAgeAds(), true);
  c.getAccountAge().audience = 'teen';
  assert.equal(c.canRequestVerifiedAgeAds(), true, 'Published snapshots cannot mutate permission');
  await h.login(null); assert.equal(c.canRequestVerifiedAgeAds(), false);
  await h.login('old'); assert.equal(c.getAccountAge().status, 'ready', 'Returning account needs no DOB');
  const newDevice = clientHarness(); newDevice.setRead(async () => ({ data: () => saved }));
  await newDevice.login('old'); assert.equal(newDevice.context.getAccountAge().status, 'ready');
  h.setRead(async () => { throw Error('offline'); });
  await c.refreshAccountAge(); assert.equal(c.getAccountAge().status, 'error'); assert.equal(c.canRequestVerifiedAgeAds(), false);
  let resolve;
  h.setRead(() => new Promise(r => { resolve = r; }));
  await h.login('adult');
  await h.login(null);
  resolve({ data: () => saved }); await flush();
  assert.equal(c.getAccountAge().status, 'signed-out', 'Stale server response cannot restore signed-out permission');
  h.setRead(async () => ({ data: () => ({ ...saved, audience: 'teen' }) }));
  await h.login('teen'); assert.equal(c.canRequestVerifiedAgeAds(), true, 'Teen is a candidate; adapter must still establish regional and consent permission');
  h.auth.currentUser = { uid: 'different' };
  assert.equal(c.isAccountAgeVerified('teen'), false, 'Account mismatch fails before auth listener catches up');
  await h.login('child'); h.setCall(async () => ({ data: { eligible: false } }));
  await c.verifyAccountAge(child); assert.equal(c.getAccountAge().status, 'blocked');
  const readsBeforeRetry = h.reads.length;
  h.setRead(() => new Promise(() => {}));
  c.retryAccountAgeEntry();
  assert.equal(c.getAccountAge().status, 'ask', 'Date correction opens immediately even without a network response');
  assert.equal(h.reads.length, readsBeforeRetry, 'Reopening the form does not fetch eligibility');
  assert.equal(c.isAccountAgeVerified('child'), false);
  assert.equal(c.canRequestVerifiedAgeAds(), false);
  await c.verifyAccountAge(child);
  assert.equal(c.getAccountAge().status, 'blocked', 'Resubmission still uses server verification');
  h.auth.currentUser = { uid: 'other' };
  c.retryAccountAgeEntry();
  assert.equal(c.getAccountAge().status, 'blocked', 'A stale screen cannot reopen another account’s form');
}
(async () => { await backend(); await client(); console.log('PASS: server DOB evaluation, minimal storage, profile preservation, retry, account restoration, device change, offline failure, auth races and ads'); })().catch(error => { console.error(error); process.exitCode = 1; });
