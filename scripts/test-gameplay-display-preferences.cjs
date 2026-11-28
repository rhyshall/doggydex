const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function main() {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync('lib/phonetic-preference-store.js', 'utf8').replace(/export /g, ''), context);
  const saved = new Map();
  const storage = { getItem: async key => saved.get(key), setItem: async (key, value) => saved.set(key, value) };
  const create = context.createPhoneticPreferenceStore;
  const quizKey = context.phoneticPreferenceKey('player');
  saved.set(quizKey, 'true');
  const quiz = create(storage, quizKey);
  const dex = create(storage, 'doggydex:show-doggydex-pronunciations:v1:player');
  const quitKey = 'doggydex:confirm-before-quitting:v1:player';
  const quit = create(storage, quitKey, true);
  assert.equal(quit.getSnapshot(), true);
  await Promise.all([quiz.initialize(), dex.initialize(), quit.initialize()]);
  assert.equal(quiz.getSnapshot(), true, 'Existing quiz preference retained');
  assert.equal(dex.getSnapshot(), false, 'Collection defaults OFF independently');
  assert.equal(quit.getSnapshot(), true, 'Quit confirmation defaults ON');
  await dex.setEnabled(true);
  await quiz.setEnabled(false);
  assert.equal(dex.getSnapshot(), true, 'Quiz toggle does not change collection');
  await quit.setEnabled(false);
  const restarted = create(storage, quitKey, true);
  await restarted.initialize();
  assert.equal(restarted.getSnapshot(), false, 'Explicit OFF survives restart despite ON default');
  const dexRestarted = create(storage, 'doggydex:show-doggydex-pronunciations:v1:player');
  await dexRestarted.initialize();
  assert.equal(dexRestarted.getSnapshot(), true);

  const source = fs.readFileSync('app/quiz.js', 'utf8');
  const body = source.match(/const requestQuizExit = useCallback\(\(\) => \{([\s\S]*?)\n  \}, \[/)[1];
  const base = { confirmBeforeQuitting: true, sessionReady: true, isLocalQuizLoading: false,
    showGameOver: false, lives: 3, guidedComplete: false, showExitConfirm: false };
  function exit(overrides = {}) {
    let dialogs = 0, exits = 0;
    const state = { ...base, leavingHomeRef: { current: false }, ...overrides,
      setShowExitConfirm: () => dialogs++, goHomeWithSpinner: () => exits++ };
    vm.runInNewContext(`(function () { ${body} })()`, state);
    return { dialogs, exits };
  }
  assert.deepEqual(exit(), { dialogs: 1, exits: 0 });
  for (const override of [{ confirmBeforeQuitting: false }, { showGameOver: true }, { lives: 0 },
    { guidedComplete: true }, { sessionReady: false }, { isLocalQuizLoading: true }]) {
    assert.deepEqual(exit(override), { dialogs: 0, exits: 1 });
  }
  assert.deepEqual(exit({ showExitConfirm: true }), { dialogs: 0, exits: 0 }, 'Repeated back does not stack dialogs');
  assert.deepEqual(exit({ leavingHomeRef: { current: true } }), { dialogs: 0, exits: 0 });
  assert.equal((source.match(/onPress=\{requestQuizExit\}/g) || []).length, 2, 'Both layouts use shared exit handler');
  assert.match(source, /BackHandler.addEventListener\('hardwareBackPress', \(\) => \{\s*requestQuizExit\(\);\s*return true;/);
  assert.match(source, /return \(\) => subscription.remove\(\)/);
  console.log('PASS: independent persisted preferences, defaults, active/completed quiz exits, repeated back and hardware wiring.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
