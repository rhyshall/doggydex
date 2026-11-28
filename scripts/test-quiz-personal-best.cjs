const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const rules = require('../lib/trainer-path-rules');
const source = fs.readFileSync('functions/index.js', 'utf8');
const handler = source.slice(source.indexOf('exports.finishTrainerQuiz ='));
const documents = new Map();
let historyReads = 0;
const ref = path => ({ path, collection: name => ({
  doc: id => ref(`${path}/${name}/${id}`),
  where: (field, op, value) => ({ prefix: `${path}/${name}/`, field, op, value }),
}) });
const context = vm.createContext({
  exports: {}, functions: { https: { onCall: fn => fn } },
  uidFor: ctx => ctx.auth.uid, catalog: async () => ({ rules }),
  fail: message => { throw Error(message); }, stamp: () => 'timestamp',
  assertActiveAccount: async () => {},
  db: { doc: ref, runTransaction: async fn => {
    const attempt = async commit => {
      const writes = [];
      const result = await fn({
        get: async target => {
          if (target.prefix) {
            historyReads++;
            return { docs: [...documents].filter(([path, value]) => path.startsWith(target.prefix) && value[target.field] === target.value)
              .map(([, value]) => ({ data: () => structuredClone(value) })) };
          }
          return { data: () => structuredClone(documents.get(target.path)) };
        },
        set: (target, data) => writes.push([target.path, data]),
        update: (target, data) => writes.push([target.path, data]),
      });
      if (commit) for (const [path, data] of writes) documents.set(path, { ...documents.get(path), ...data });
      return result;
    };
    await attempt(false);
    return attempt(true);
  } },
});
vm.runInContext(handler, context);
vm.runInContext(fs.readFileSync('lib/quiz-personal-best.js', 'utf8').replace('export function', 'function'), context);
const finish = (id, count) => context.exports.finishTrainerQuiz({ sessionId: id, uid: 'player', expectedCorrectCount: count }, { auth: { uid: 'player' } });
const session = (id, score, eligible) => documents.set(`users/player/quizSessions/${id}`, { score, correctCount: score, bestStreak: score, eligible, completed: false });
(async () => {
  documents.set('users/player', { totalXP: 1000, leaderboardEligible: true });
  documents.set('users/player/quizSessions/old', { completed: true, score: 25 });
  session('incomplete', 999, false);
  session('astra', 47, false); // Eligibility unlocked during this run.
  const reward = await finish('astra', 47);
  assert.equal(reward.eligible, false);
  assert.equal(reward.previousPersonalHighScore, 25);
  assert.equal(reward.personalHighScore, 47);
  assert.equal(reward.isNewPersonalHighScore, true);
  assert.equal(context.quizPersonalBest(reward).isNewHighScore, true);
  assert.equal(documents.has('leaderboardRecords/player'), false, 'Practice runs never enter the leaderboard');
  assert.equal(documents.get('users/player').personalHighScore, 47);
  const xp = documents.get('users/player').totalXP;
  assert.equal(xp, 1025, 'Record tracking changes no XP awards');
  assert.deepEqual(JSON.parse(JSON.stringify(await finish('astra', 47))), JSON.parse(JSON.stringify(reward)), 'Retries return the original record celebration flag');
  assert.equal(documents.get('users/player').totalXP, xp);
  const reads = historyReads;
  for (const score of [30, 47]) {
    session(`tie-${score}`, score, false);
    const result = await finish(`tie-${score}`, score);
    assert.equal(result.isNewPersonalHighScore, false);
    assert.equal(result.personalHighScore, 47);
  }
  assert.equal(historyReads, reads, 'History backfill only runs before the personal baseline exists');
  session('ranked', 35, true);
  const ranked = await finish('ranked', 35);
  assert.equal(ranked.highScore, 35);
  assert.equal(ranked.isNewHighScore, true, 'Competitive record remains independent');
  assert.equal(ranked.personalHighScore, 47);
  assert.equal(context.quizPersonalBest(ranked).isNewHighScore, false, 'A lower competitive record is not a new personal best');
  session('better', 60, true);
  const better = await finish('better', 60);
  assert.equal(better.isNewPersonalHighScore, true);
  assert.equal(better.highScore, 60);
  assert.equal(documents.get('leaderboardRecords/player').highScore, 60);
  session('unsynced', 80, true);
  await assert.rejects(finish('unsynced', 81), /Waiting for every quiz answer/);
  assert.equal(documents.get('users/player').personalHighScore, 60);
  documents.set('users/player', { totalXP: 1000, leaderboardEligible: true });
  documents.set('leaderboardRecords/player', { highScore: 106 });
  session('existing', 90, true);
  assert.equal((await finish('existing', 90)).isNewPersonalHighScore, false, 'Existing leaderboard record seeds the personal baseline');
  assert.equal(context.quizPersonalBest({ eligible: true, highScore: 90, isNewHighScore: true }).isNewHighScore, true, 'Old confirmed receipts still work');
  assert.equal(context.quizPersonalBest({ eligible: false }).highScore, null, 'Unconfirmed records are not fabricated');
  const quiz = fs.readFileSync('app/quiz.js', 'utf8');
  assert.equal((quiz.match(/\{isNewHighScore \? \(/g) || []).length, 2, 'Both game-over layouts allow a personal record before leaderboard eligibility');
  const receiptEffect = quiz.slice(quiz.indexOf('const finalizedRunRef'), quiz.indexOf('const finishGameOverRewardFlow'));
  assert(receiptEffect.indexOf('setHighScore(personalBest.highScore)') < receiptEffect.indexOf('if (!gameOverSummaryFinished)'), 'Late confirmation updates the record before tier/reward presentation');
  console.log('PASS: personal best before eligibility, historical baseline, ranked/practice separation, ties, lower scores, retry idempotency, sync guard and both game-over layouts.');
})().catch(error => { console.error(error); process.exitCode = 1; });
