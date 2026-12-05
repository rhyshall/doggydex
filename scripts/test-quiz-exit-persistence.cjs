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
    setTimer: () => 1, clearTimer() {},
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
  const handler = source.slice(source.indexOf('  const goHomeWithSpinner ='), source.indexOf('  const requestQuizExit ='));
  let navigated = 0, cancelled = 0, error, saving, confirmations = 0, resultError;
  let resolveSave, rejectSave;
  const bindings = { useCallback: fn => fn, leavingHomeRef: { current: false },
    setExitSaveError: value => { error = value; }, setIsLeavingToHome: value => { saving = value; },
    setReplayError: value => { resultError = value; }, showGameOver: false, guidedMountedRef: { current: true },
    auth: { currentUser: { uid: 'player' } }, quizSync: { flushPersistence: () => new Promise((yes, no) => { resolveSave = yes; rejectSave = no; }) },
    answerSequence: { current: { cancel: () => { cancelled++; } } }, timeoutCleanupRef: { current() {} }, streakSessionRef: { current: 0 },
    setShowTimesUp() { assert.fail('Do not remove timeout content before the route transition'); }, setShowExitConfirm: value => { assert.notEqual(value, false, 'Keep the quit dialog mounted through navigation'); if (value) confirmations++; }, router: { replace: path => { assert.equal(path, '/'); navigated++; } },
  };
  const run = vm.runInNewContext(handler + '\ngoHomeWithSpinner;', bindings);
  const first = run(); await run(); assert.equal(navigated, 0); assert.equal(cancelled, 0);
  rejectSave(Error('disk full')); await first;
  assert.ok(error); assert.equal(saving, false); assert.equal(navigated, 0);
  const retry = run(); resolveSave(); await retry;
  assert.equal(navigated, 1); assert.equal(cancelled, 1);
  bindings.leavingHomeRef.current = false;
  bindings.showGameOver = true;
  confirmations = 0;
  const resultsExit = run(); await run();
  rejectSave(Error('disk full')); await resultsExit;
  assert.match(resultError, /Tap Main Menu to retry/);
  assert.equal(confirmations, 0, 'Results errors stay inline, without a quit confirmation');
  assert.equal(navigated, 1);
  const resultsRetry = run(); resolveSave(); await resultsRetry;
  assert.equal(navigated, 2); assert.equal(confirmations, 0);
  bindings.leavingHomeRef.current = false;
  const switched = run(); bindings.auth.currentUser = { uid: 'other' }; resolveSave(); await switched;
  assert.equal(navigated, 2, 'A stale account cannot navigate after saving');
  assert.equal((source.match(/>Main Menu<\/ThemedText>/g) || []).length, 2);
  assert(!source.includes('viewDoggyDexRewards'));
  assert(!/<SplashTransition overlay message="Returning home/.test(source), 'Returning to a ready home must not flash loading artwork');
  assert.equal((source.match(/accessibilityLabel="Returning home"/g) || []).length, 2, 'Both layouts block repeated interactions without changing the outgoing screen');
  const home = fs.readFileSync('app/(tabs)/index.jsx', 'utf8');
  assert(home.includes('return () => { homeFocusedRef.current = false; setIsHomeFocused(false); setIsLaunchingQuiz(false); };'), 'Blur clears the launch cover before Home can regain focus');
  console.log('PASS: exit awaits local persistence, offline sync survives, storage failure blocks navigation, retry and duplicate exit protection.');
})().catch(error => { console.error(error); process.exitCode = 1; });
