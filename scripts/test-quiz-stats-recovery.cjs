const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const disk = new Map(), serverReceipts = new Set();
const counts = { correctAnswers: 0, totalAnswers: 0 };
let offline = true, loseResponse = false, uid = 'player';
const settle = async () => { for (let i = 0; i < 250; i++) await Promise.resolve(); };
function boot() {
  const context = vm.createContext({
    console: { warn() {} },
    setTimeout: () => 1, clearTimeout() {},
    AsyncStorage: { getItem: async key => disk.get(key) || null, setItem: async (key, value) => { disk.set(key, value); } },
    auth: { get currentUser() { return uid ? { uid } : null; } }, functions: {},
    httpsCallable: () => async operation => {
      if (offline) throw Object.assign(Error('Unavailable'), { code: 'functions/unavailable' });
      if (!serverReceipts.has(operation.answerId)) {
        serverReceipts.add(operation.answerId);
        counts.totalAnswers++;
        if (operation.correct) counts.correctAnswers++;
      }
      if (loseResponse) { loseResponse = false; throw Error('Response lost after commit'); }
      return {};
    },
    recordCorrectAnswer: async () => ({ xpAwarded: 10 }),
    awardDailyQuizCompletion: async () => ({}),
  });
  vm.runInContext(fs.readFileSync('lib/quiz-sync-queue.js', 'utf8').replace('export function', 'function'), context);
  vm.runInContext(fs.readFileSync('lib/quiz-sync-store.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '')
    + '\nthis.queues = { quizSync, quizStatsSync };', context);
  return context.queues;
}
(async () => {
  let queues = boot();
  const answer = { uid, id: 'correct', runId: 'run', kind: 'answer', trackStats: true, answer: {} };
  await queues.quizSync.enqueue(answer);
  await queues.quizSync.enqueue({ ...answer, id: 'wrong', kind: 'attempt' });
  await queues.quizSync.enqueue({ ...answer, id: 'finish', kind: 'finish' });
  await settle();
  assert.equal(queues.quizSync.snapshot(uid).pending.length, 0, 'Rewards finish while statistics are offline');
  assert.equal(queues.quizStatsSync.snapshot(uid).pending.length, 2);
  queues = boot(); // Process restart must restore the original durable IDs.
  offline = false; loseResponse = true;
  queues.quizStatsSync.wake(); await settle();
  assert.equal(counts.totalAnswers, 1);
  assert.equal(queues.quizStatsSync.snapshot(uid).pending.length, 2);
  uid = null; queues.quizStatsSync.wake(); await settle();
  assert.equal(counts.totalAnswers, 1, 'Sign-out cannot send another account\'s answers');
  uid = 'player'; queues.quizStatsSync.wake(); await settle();
  assert.deepEqual(counts, { correctAnswers: 1, totalAnswers: 2 });
  assert.equal(queues.quizStatsSync.snapshot(uid).pending.length, 0);
  await queues.quizSync.enqueue(answer); await settle();
  assert.equal(counts.totalAnswers, 2, 'Repeated source submission cannot count twice');
  console.log('PASS: actual queues preserve stats offline, restore after restart, replay ambiguous responses once, and recover after sign-in');
})().catch(error => { console.error(error); process.exitCode = 1; });
