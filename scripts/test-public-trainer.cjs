const assert = require('node:assert/strict');
const { publicProfile, createPublicTrainer } = require('../functions/public-trainer');
const secret = 'PRIVATE_ACCOUNT_DATA';
const profile = publicProfile({
  username: 'Bandit', totalXP: 100, email: secret, providers: [secret], uid: secret,
  createdAt: { toMillis: () => 1234 }, firstDiscovery: { breedId: 'beagle', coatId: 'beagle__black_tan_white', secret },
  onboarding: { firstDiscoveryVersion: 3, secret }, trainerPathState: { wildcardAssignments: { 4: 'beagle' }, secret, graduation: { status: 'celebrated', trainerClass: 'companion', secret } },
  quizStats: { correctAnswers: 3, totalAnswers: 4, secret }, competitiveRecords: { highScore: 5, secret },
  collectionMilestones: { doggydexComplete: { earnedAt: { toMillis: () => 456 }, secret }, secret },
});
assert(!JSON.stringify(profile).includes(secret));
assert.equal(profile.createdAt, 1234);
assert.equal(profile.firstDiscovery.breedId, 'beagle');
assert.equal(profile.collectionMilestones.doggydexComplete.earnedAt, 456);
const docs = new Map([['users/target', { username: 'Bandit', email: secret }], ['ageEligibility/viewer', { version: 1, eligible: true, audience: 'adult' }]]);
let collectionReads = 0;
const db = {
  doc: path => ({ get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }) }),
  collection: path => ({ get: async () => {
    collectionReads++;
    assert.equal(path, 'users/target/breedProgress');
    return { docs: [{ id: 'beagle', data: () => ({ discovered: true, unlockedCoats: ['beagle__black_tan_white'], secret }) }] };
  } }),
};
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const read = createPublicTrainer({ db, HttpsError });
async function main() {
  await assert.rejects(read({ uid: 'target' }, {}), { code: 'unauthenticated' });
  await assert.rejects(read({ uid: 'invalid/path' }, { auth: { uid: 'viewer' } }), { code: 'invalid-argument' });
  const result = await read({ uid: 'target' }, { auth: { uid: 'viewer' } });
  assert.equal(result.profile.username, 'Bandit');
  assert.equal(result.records.beagle.discovered, true);
  assert(!JSON.stringify(result).includes(secret));
  await read({ uid: 'target', includeCollection: false }, { auth: { uid: 'viewer' } });
  assert.equal(collectionReads, 1, 'Leaderboard identities do not read collections');
  docs.set('accountDeletionJobs/viewer', {});
  await assert.rejects(read({ uid: 'target' }, { auth: { uid: 'viewer' } }), { code: 'permission-denied' });
  docs.delete('accountDeletionJobs/viewer'); docs.set('accountDeletionJobs/target', {});
  await assert.rejects(read({ uid: 'target' }, { auth: { uid: 'viewer' } }), { code: 'not-found' });
  docs.delete('accountDeletionJobs/target'); docs.delete('users/target');
  await assert.rejects(read({ uid: 'target' }, { auth: { uid: 'viewer' } }), { code: 'not-found' });
  console.log('PASS: public allowlists, verified account access, missing/deleting accounts, read-only backend');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
