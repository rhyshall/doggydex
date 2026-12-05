const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
assert(source.includes('useState({ startTotalXP: null, endTotalXP: null })'), 'Unknown progress must not become Level 1 / zero XP');
assert(source.includes('startTotalXP: savedUserData.totalXP, endTotalXP: savedUserData.totalXP'), 'Loaded trainer XP seeds pending results');
assert(source.includes('score > 0 && Number.isFinite(xpEndTotal)'), 'Unknown trainer XP is not rendered as zero');
assert.equal((source.match(/resultSaveState === 'error' \? <Pressable accessibilityRole="button" onPress=\{\(\) => setResultSaveAttempt\(n => n \+ 1\)\}/g) || []).length, 2, 'Both modal layouts expose an enabled sync retry after failure');
const confirmation = source.slice(source.indexOf('  const finalizedRunRef ='), source.indexOf('  const finishGameOverRewardFlow ='));
const effect = source.slice(source.indexOf('  // Show game over modal when lives reach zero'), source.indexOf('  // Animate high score fade-in'));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const settle = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
// Pending summaries may reveal confirmed rewards, but must never acknowledge
// an unfinished run (which could still receive XP and discoveries).
const pendingPreview = source.slice(source.indexOf('    if (pending) {'), source.indexOf('    let isCancelled = false;', source.indexOf('    if (pending) {')));
const preview = {};
vm.runInNewContext(`(() => { ${pendingPreview} })()`, {
  pending: true, endTotal: 140,
  setDisplayedTotalXp: value => { preview.xp = value; },
  setShowUnlocks: value => { preview.unlocks = value; },
  getLevelProgress: () => ({ percentage: 40 }),
  xpFill: { setValue: value => { preview.fill = value; } },
  rewardOpacity: { setValue: value => { preview.opacity = value; } },
  rewardTranslateY: { setValue() {} }, rewardScale: { setValue() {} },
  chipAnims: [], unlockAnims: [],
  onFinishedRef: { current: () => assert.fail('Pending rewards must not acknowledge the run') },
});
assert.deepEqual(preview, { xp: 140, fill: 40, unlocks: true, opacity: 1 });
assert.equal((source.match(/visible=\{gameOverRewardVisible\}/g) || []).length, 2, 'Both layouts reveal the summary independently of final sync');
assert.equal((source.match(/pending=\{!\['confirmed', 'saved'\].includes\(resultSaveState\)\}/g) || []).length, 2);
class Value { setValue() {} addListener() { return 1; } removeListener() {} }
function harness() {
  const daily = deferred(), timers = [], states = {}, bindings = {};
  for (const name of effect.match(/}, \[([^\]]+)\]\);/)[1].split(',').map(s => s.trim())) bindings[name] = () => {};
  for (const name of ['scoreOpacity', 'bestStreakOpacity', 'highScoreOpacity', 'highScoreScale', 'buttonsOpacity', 'modalOpacity', 'modalTranslateY', 'modalScale', 'scoreScale']) bindings[name] = new Value();
  for (const name of (effect + confirmation).matchAll(/\bset([A-Z]\w*)\(/g)) bindings[`set${name[1]}`] = value => { states[name[1]] = value; };
  let calls = 0, duplicateFinishes = 0;
  Object.assign(bindings, {
    finishQuizMusic() {},
    useState: initial => [initial, value => { states.AdRewardsSettledRun = value; }],
    quizPersonalBest: require('../lib/quiz-personal-best').quizPersonalBest,
    replayInFlightRef: { current: false }, replayStarting: false,
    modern: true, guided: false, gameOverSummaryFinished: false, quizRunId: 'run', authState: { user: { uid: 'player' } },
    syncState: { receipts: [], error: null }, finishingRunRef: { current: null }, activeQuizRunRef: { current: 'run' }, guidedMountedRef: { current: true },
    trainerFlow: { celebrateLegendary: async () => true }, router: {}, showTierUnlocks: async () => true,
    currentTrainerQuiz: () => ({ id: 'server-run' }),
    quizSync: { enqueue: op => { calls++; bindings.lastOperation = op; return daily.promise; }, wake() {} },
    useRef: () => bindings.finalized || (bindings.finalized = { current: null }),
    lives: 0, score: 8, bestStreak: 4, resultSaveAttempt: 0, gameOverReduceMotion: false,
    resultSaveRunRef: { current: -1 }, gameOverSoundPlayedRef: { current: false }, dailyQuizBonusHandledRef: { current: false },
    gameOverSequenceTimeoutsRef: { current: [] }, gameOverScoreCounterRef: { current: null }, gameOverScoreListenerRef: { current: null },
    auth: { currentUser: { uid: 'player' } }, SFX: {}, HAPTIC: {}, playSoundEffect() {}, triggerHaptic() {},
    RNAnimated: { Value, parallel: () => ({ start() {} }), timing: () => ({ start() {} }) }, GAME_OVER_REWARD_EASING: null, RNEasing: { bezier: () => null },
    setTimeout: fn => { timers.push(fn); return timers.length; }, useEffect: fn => fn(),
    withPersistenceDeadline: fn => fn(),
    awardDailyQuizCompletion: () => { calls++; return daily.promise; },
    recordQuizLeaderboardResult: async () => { duplicateFinishes++; return {}; },
  });
  const context = vm.createContext(bindings);
  const run = () => vm.runInContext(effect, context);
  return { context, daily, states, run, confirm: () => vm.runInContext('(() => {' + confirmation + '})()', context), operation: () => bindings.lastOperation, paint: () => { while (timers.length) timers.shift()(); }, calls: () => calls, duplicateFinishes: () => duplicateFinishes };
}
(async () => {
  const h = harness(); h.run(); h.paint();
  assert.equal(h.states.ShowGameOver, true, 'Out of Lives appears before sync responds');
  assert.equal(h.states.GameOverActionsReady, true, 'Leaving the screen remains possible offline');
  assert.equal(h.states.ResultSaveState, 'saving');
  h.run(); assert.equal(h.calls(), 1);
  assert.equal(h.operation().expectedCorrectCount, 8);
  assert.equal(h.operation().trainerSession.id, 'server-run');
  h.daily.resolve(); await settle(); h.confirm(); await settle();
  assert.equal(h.states.ResultSaveState, 'saving', 'A local append is not a confirmed leaderboard result');
  assert.equal(h.states.HighScore, undefined);
  h.context.syncState.receipts = [{ operation: h.operation(), reward: { eligible: true, highScore: 8, isNewHighScore: true, level: 2 } }];
  h.confirm(); await settle();
  assert.equal(h.states.ResultSaveState, 'confirmed', 'Confirmed discoveries and levels appear before full tier celebrations');
  h.context.gameOverSummaryFinished = true;
  h.confirm(); await settle();
  assert.equal(h.states.ResultSaveState, 'saved'); assert.equal(h.states.HighScore, 8);
  assert.equal(h.states.IsNewHighScore, true);
  h.context.syncState.receipts[0].reward.highScore = 99;
  h.confirm(); await settle(); assert.equal(h.states.HighScore, 99, 'The displayed personal best follows the latest confirmed receipt');
  const failed = harness(); failed.run(); failed.paint(); failed.daily.reject(Error('disk full')); await settle();
  assert.equal(failed.states.ResultSaveState, 'error'); assert.equal(failed.states.ShowGameOver, true);
  failed.context.resultSaveAttempt++;
  failed.context.quizSync.enqueue = async () => {};
  failed.run(); await settle(); assert.equal(failed.states.ResultSaveState, 'saving');
  failed.context.syncState.error = 'offline'; failed.confirm(); await settle();
  assert.equal(failed.states.ResultSaveState, 'error'); assert.equal(failed.states.HighScore, undefined);
  console.log('PASS: immediate results entrance, offline exit, durable finish/session/count, no speculative leaderboard, confirmed receipt only, once-only finalization and local retry.');
})().catch(error => { console.error(error); process.exitCode = 1; });
