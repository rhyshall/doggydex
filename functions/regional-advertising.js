const crypto = require('node:crypto');
const configuration = require('./config/advertising-regions.json');
const { isEligible } = require('./age-eligibility');
const CHOICE_VERSION = 1;
function regionPolicy(country, subdivision, now = Date.now(), config = configuration) {
  const expiry = Date.parse(`${config.reviewExpiresOn}T00:00:00Z`);
  if (!Number.isFinite(expiry) || now >= expiry) return null;
  const rule = config.countries?.[country];
  if (!rule?.enabled || rule.mode !== 'restricted' || !rule.requireAffirmativeChoice
    || rule.excluded?.[subdivision] || !Array.isArray(rule.subdivisions) || !rule.subdivisions.includes(subdivision)) return null;
  return { region: `${country}-${subdivision}`, policyVersion: config.version };
}
function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
}
function verify(token, secret, type, now = Date.now()) {
  if (typeof secret !== 'string' || secret.length < 32 || typeof token !== 'string' || token.length > 4096
    || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  try {
    const [body, signature, extra] = token.split('.');
    const expected = crypto.createHmac('sha256', secret).update(body).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (extra || actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    const value = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (value.type !== type || !Number.isFinite(value.iat) || !Number.isFinite(value.exp)
      || value.iat > now + 5000 || value.exp <= now || value.exp > value.iat + 60000) return null;
    return value;
  } catch { return null; }
}
function subject(uid, secret) { return crypto.createHmac('sha256', secret).update(`account:${uid}`).digest('hex'); }
function createRegionalAdvertising({ db, HttpsError, secret, regionServiceUrl = () => '', timestamp = value => value, now = Date.now }) {
  function uidFor(context) {
    if (!context.auth?.uid) throw new HttpsError('unauthenticated', 'Please sign in.');
    return context.auth.uid;
  }
  async function records(tx, uid) {
    const [age, deletion, choice] = await Promise.all([
      tx.get(db.doc(`ageEligibility/${uid}`)), tx.get(db.doc(`accountDeletionJobs/${uid}`)), tx.get(db.doc(`advertisingChoices/${uid}`)),
    ]);
    return { allowed: !deletion.exists && isEligible(age.data()) && age.data().audience === 'teen', choice: choice.data() };
  }
  async function setChoice(data, context) {
    const uid = uidFor(context);
    if (data?.accountUid !== uid || typeof data?.enabled !== 'boolean' || data?.version !== CHOICE_VERSION) throw new HttpsError('invalid-argument', 'Invalid advertising choice.');
    return db.runTransaction(async tx => {
      const state = await records(tx, uid);
      if (!state.allowed) throw new HttpsError('permission-denied', 'Verified teen account required.');
      tx.set(db.doc(`advertisingChoices/${uid}`), { version: CHOICE_VERSION, enabled: data.enabled, updatedAt: now() });
      tx.delete(db.doc(`advertisingEligibility/${uid}`));
      return { enabled: data.enabled, version: CHOICE_VERSION };
    });
  }
  async function challenge(_, context) {
    const uid = uidFor(context), key = secret();
    if (!key || key.length < 32) return { allowed: false };
    return db.runTransaction(async tx => {
      const state = await records(tx, uid);
      if (!state.allowed || state.choice?.enabled !== true || state.choice.version !== CHOICE_VERSION) return { allowed: false };
      const time = now();
      return { regionServiceUrl: regionServiceUrl(), challenge: sign({ type: 'region-challenge', sub: subject(uid, key), nonce: crypto.randomBytes(16).toString('hex'), iat: time, exp: time + 60000 }, key) };
    });
  }
  async function permission(data, context) {
    const uid = uidFor(context), key = secret();
    const proof = verify(data?.proof, key, 'region-proof', now());
    const region = proof && proof.sub === subject(uid, key) && regionPolicy(proof.country, proof.subdivision, now());
    return db.runTransaction(async tx => {
      const state = await records(tx, uid);
      // No raw IP, DOB or signed proof is stored. Denials remove any prior grant.
      if (!region || !state.allowed || state.choice?.enabled !== true || state.choice.version !== CHOICE_VERSION) {
        tx.delete(db.doc(`advertisingEligibility/${uid}`));
        return { allowed: false };
      }
      const time = now();
      if (proof.exp <= time) return { allowed: false };
      const grant = { version: 1, uid, mode: 'restricted', ...region, choiceVersion: CHOICE_VERSION,
        regionalReviewApproved: true, restrictedProcessingPermitted: true, locationSource: 'trusted-region-service',
        checkedAt: time, expiresAt: proof.exp };
      // Return a short-lived decision directly. It is never restored from a cache.
      tx.set(db.doc(`advertisingEligibility/${uid}`), { ...grant, checkedAt: timestamp(time), expiresAt: timestamp(proof.exp) });
      return grant;
    });
  }
  return { setChoice, challenge, permission };
}
module.exports = { regionPolicy, sign, verify, createRegionalAdvertising, CHOICE_VERSION };
