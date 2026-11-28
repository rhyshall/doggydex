const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const handler = source.slice(source.indexOf('  async function handlePlayAgain()'), source.indexOf('  if (sessionError) return'));
// Exercise the real restart gates; replace only the unrelated animation reset.
const code = handler.slice(0, handler.indexOf('    const nextRunId ='))
  + '    restartCommitted = true; committed();\n'
  + handler.slice(handler.lastIndexOf('    } catch {'));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function harness() {
  const disk = deferred(), server = deferred();
  let starts = 0, commits = 0, busy, error;
  const bindings = {
    replayInFlightRef: { current: false }, trainerFlow: { blocked: false }, progressionReward: null, rankPopupActive: false, tierCelebration: null,
    setReplayStarting: value => { busy = value; }, setReplayError: value => { error = value; },
    timeoutCleanupRef: { current() {} }, timesUpAnim: { stopAnimation() {}, setValue() {} }, setShowTimesUp() {},
    answerSequence: { current: { cancel() {} } }, streakSessionRef: { current: 0 }, guidedMountedRef: { current: true },
    auth: { currentUser: { uid: 'player' } }, quizSync: { flushPersistence: uid => { assert.equal(uid, 'player'); return disk.promise; } },
    modern: true, setSessionReady() {}, setSessionError() {}, setRecordsEligible() {},
    startTrainerQuiz: uid => { assert.equal(uid, 'player'); starts++; return server.promise; },
    committed: () => { commits++; },
  };
  const replay = vm.runInNewContext(code + '\nhandlePlayAgain', bindings);
  return { replay, disk, server, bindings, state: () => ({ starts, commits, busy, error }) };
}
(async () => {
  const h = harness();
  const replay = h.replay(); await h.replay();
  assert.equal(h.state().starts, 0); assert.equal(h.state().busy, true);
  h.disk.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(h.state().starts, 1, 'Start the next session after local save, without cloud finalization');
  h.server.resolve({ eligible: true }); await replay;
  assert.equal(h.state().commits, 1); assert.equal(h.state().busy, false);

  const failed = harness(); const attempt = failed.replay();
  failed.disk.reject(Error('disk full')); await attempt;
  assert.equal(failed.state().starts, 0); assert.match(failed.state().error, /save on this device/);
  assert.equal(failed.bindings.replayInFlightRef.current, false, 'Local failure permits retry');
  const switched = harness(); const stale = switched.replay();
  switched.bindings.auth.currentUser = { uid: 'other' }; switched.disk.resolve(); await stale;
  assert.equal(switched.state().starts, 0); assert.equal(switched.state().commits, 0);
  const blocked = harness(); blocked.bindings.trainerFlow.blocked = true; await blocked.replay();
  assert.equal(blocked.state().starts, 0);

  // Real durable queue: a slow old run cannot be lost or be overtaken by the new run.
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync('lib/quiz-sync-queue.js', 'utf8').replace('export function', 'function'), context);
  const network = deferred(), sent = [], persisted = [];
  const queue = context.createQuizSyncQueue({
    storage: { getItem: async () => null, setItem: async (_, json) => persisted.push(JSON.parse(json)) },
    getUid: () => 'player', setTimer: () => 1, clearTimer() {}, shouldPresent: () => true,
    send: async operation => { sent.push(operation.id); if (operation.id === 'answer-old') await network.promise; return {}; },
  });
  const op = (id, runId, kind) => ({ uid: 'player', id, runId, kind, trainerSession: { id: runId } });
  await queue.enqueue(op('answer-old', 'old', 'answer'));
  await queue.enqueue(op('finish-old', 'old', 'finish'));
  await queue.flushPersistence('player');
  await queue.enqueue(op('answer-new', 'new', 'answer'));
  assert.deepEqual(sent, ['answer-old']);
  assert.equal(persisted.at(-1).pending.length, 3);
  network.resolve();
  for (let i = 0; i < 100; i++) await Promise.resolve();
  assert.deepEqual(sent, ['answer-old', 'finish-old', 'answer-new']);
  assert.equal(queue.snapshot('player').receipts.length, 3, 'Unshown rewards survive replay');
  assert(!source.includes("disabled={!['saved', 'error'].includes(resultSaveState)}"));
  assert.equal((source.match(/replayStarting \? 'Starting\.\.\.' : 'Play Again'/g) || []).length, 2);
  assert(!source.includes('key={quizRunId} runId={quizRunId} allowPresentation='), 'Next quiz can recover unshown receipts');
  console.log('PASS: replay waits only for local saving and new session; duplicate taps, disk failure, account change, reward blockers, cross-run FIFO and retained rewards.');
})().catch(error => { console.error(error); process.exitCode = 1; });
