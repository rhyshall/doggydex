const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({ setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync('lib/quiz-sync-queue.js', 'utf8').replace('export function', 'function'), context);
(async () => {
  let release, fail = false, saved;
  const gate = new Promise(resolve => { release = resolve; });
  const queue = context.createQuizSyncQueue({
    storage: { getItem: async () => null, setItem: async (_, value) => { await gate; if (fail) throw Error('disk full'); saved = value; } },
    getUid: () => 'player', send: () => new Promise(() => {}),
  });
  const op = { uid: 'player', id: 'answer', runId: 'run', kind: 'answer' };
  const append = queue.enqueue(op);
  let left = false;
  const exit = queue.flushPersistence('player').then(() => { left = true; });
  await Promise.resolve(); assert.equal(left, false);
  release(); await append; await exit;
  assert.equal(JSON.parse(saved).pending[0].id, 'answer');
  assert.equal(left, true, 'Network delay must not block exit after durable storage');
  fail = true;
  await assert.rejects(queue.enqueue({ ...op, id: 'second' }), /disk full/);
  await assert.rejects(queue.flushPersistence('player'), /disk full/);
  fail = false; await queue.flushPersistence('player');
  assert.equal(JSON.parse(saved).pending.length, 2, 'Retry preserves failed progress without duplicates');

  const source = fs.readFileSync('app/quiz.js', 'utf8');
  const handler = source.slice(source.indexOf('  const goHomeWithSpinner ='), source.indexOf('  async function handlePlayAgain()'));
  let navigated = 0, cancelled = 0, error, saving;
  let resolveSave, rejectSave;
  const bindings = { useCallback: fn => fn, leavingHomeRef: { current: false },
    setExitSaveError: value => { error = value; }, setIsLeavingToHome: value => { saving = value; },
    auth: { currentUser: { uid: 'player' } }, quizSync: { flushPersistence: () => new Promise((yes, no) => { resolveSave = yes; rejectSave = no; }) },
    answerSequence: { current: { cancel: () => { cancelled++; } } }, timeoutCleanupRef: { current() {} }, streakSessionRef: { current: 0 },
    setShowTimesUp() {}, setShowExitConfirm() {}, router: { replace: () => { navigated++; } },
  };
  const run = vm.runInNewContext(handler + '\ngoHomeWithSpinner;', bindings);
  const first = run(); await run(); assert.equal(navigated, 0); assert.equal(cancelled, 0);
  rejectSave(Error('disk full')); await first;
  assert.ok(error); assert.equal(saving, false); assert.equal(navigated, 0);
  const retry = run(); resolveSave(); await retry;
  assert.equal(navigated, 1); assert.equal(cancelled, 1);
  console.log('PASS: exit awaits local persistence, offline sync survives, storage failure blocks navigation, retry and duplicate exit protection.');
})().catch(error => { console.error(error); process.exitCode = 1; });
