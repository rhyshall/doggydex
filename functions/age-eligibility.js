// Self-reported age screening, not identity verification. Never log the payload.
function classifyBirthDate(date, today = new Date()) {
  if (!date || !/^\d{4}$/.test(String(date.year)) || !/^\d{1,2}$/.test(String(date.month)) || !/^\d{1,2}$/.test(String(date.day))) return null;
  const y = Number(date.year), m = Number(date.month), d = Number(date.day);
  const birth = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || birth.getUTCFullYear() !== y || birth.getUTCMonth() !== m - 1 || birth.getUTCDate() !== d || birth > today) return null;
  const age = today.getUTCFullYear() - y - (today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d) ? 1 : 0);
  return age < 13 ? 'under13' : age < 18 ? 'teen' : 'adult';
}
const isEligible = record => record?.version === 1 && record?.eligible === true && ['teen', 'adult'].includes(record.audience);
function createAgeEligibility({ db, stamp, HttpsError, now = () => new Date() }) {
  return async (data, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Please sign in.');
    if (data?.accountUid && data.accountUid !== uid) throw new HttpsError('failed-precondition', 'Account changed. Please try again.');
    const audience = classifyBirthDate(data, now());
    if (!audience) throw new HttpsError('invalid-argument', 'Enter a valid date of birth.');
    return db.runTransaction(async tx => {
      const ref = db.doc(`ageEligibility/${uid}`);
      const [saved, deletion] = await Promise.all([tx.get(ref), tx.get(db.doc(`accountDeletionJobs/${uid}`))]);
      if (deletion.exists) throw new HttpsError('permission-denied', 'Account deletion is in progress.');
      // An existing grant is immutable: retries cannot promote a teen to adult.
      if (isEligible(saved.data())) return saved.data();
      const record = { version: 1, eligible: audience !== 'under13', audience, verifiedAt: stamp() };
      tx.set(ref, record);
      return { version: record.version, eligible: record.eligible, audience };
    });
  };
}
module.exports = { classifyBirthDate, isEligible, createAgeEligibility };
