const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { getGuidedAnswerResult, getGuidedQuestionMessage, getGuidedResultMessage } = require('../lib/guided-quiz-rules');
const { getStreakBonusXP } = require('../lib/progression-rules');
assert.equal(getGuidedQuestionMessage(0), null, 'The first question is playable without dismissing an introduction');
assert.equal(getGuidedQuestionMessage(1), null, 'do not introduce XP before the player discovers it');
assert.equal(getGuidedQuestionMessage(2), null, 'do not spoil the streak bonus before question three');

// Exercise the actual screen handlers without Firebase, a device, or real timers.
// This verifies that the guided branches cannot fall through to real rewards.
const source = fs.readFileSync('app/quiz.js', 'utf8');
const handlers = [];
let routeSource;
babel.transformSync(source, {
  configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] },
  plugins: [() => ({ visitor: { FunctionDeclaration(path) {
    if (path.node.id?.name === 'QuizRoute') routeSource = source.slice(path.node.start, path.node.end);
    if (['handlePick', 'continueGuidedTutorial', 'presentGuidedResult'].includes(path.node.id?.name)) {
      handlers.push(source.slice(path.node.start, path.node.end));
    }
  } } })],
});
assert.equal(handlers.length, 3);
let mode = 'tutorial';
let profile = { username: 'Trainer' };
const { shouldOfferGuidedTutorial } = require('../lib/onboarding-rules');
const { needsFirstDiscovery } = require('../lib/first-discovery-rules');
const routeContext = vm.createContext({
  useLocalSearchParams: () => ({ mode }), MemoizedQuizScreen() {}, Redirect() {},
  useTrainerProfile: () => ({ user: { uid: 'player' }, profile, loading: false }),
  shouldOfferGuidedTutorial, needsFirstDiscovery,
  React: { createElement: (type, props) => ({ type, ...props }) },
});
vm.runInContext(babel.transformSync(routeSource, { configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx'] }).code, routeContext);
const practiceRoute = routeContext.QuizRoute();
mode = undefined;
const normalRoute = routeContext.QuizRoute();
assert.notEqual(practiceRoute.key, normalRoute.key, 'starting real play must remount gameplay state');
assert.equal(normalRoute.guided, false);
profile = { username: 'Trainer', onboarding: { eligible: true } };
assert.equal(routeContext.QuizRoute().href, '/quiz?mode=tutorial');
profile = { username: 'Trainer', onboarding: { eligible: true, hasCompletedGuidedTutorial: true, firstDiscoveryVersion: 1 } };
assert.equal(routeContext.QuizRoute().href, '/first-discovery');
profile.firstDiscoverySetup = { stage: 'complete' };
assert.equal(routeContext.QuizRoute().guided, false);

function harness(guided = true) {
  const scheduled = [], saves = [], bonuses = [], discoveries = [], sounds = [];
  let prepared = 0, failSave = false;
  const anim = { setValue() {}, stopAnimation() {} };
  const animation = { start(done) { done?.({ finished: true }); } };
  const context = vm.createContext({
    ...require('../lib/quiz-exploration'), rankPopupActive: false,
    rewardAnswerAnchor: { current: null }, starterIdentity: { current: null },
    modern: false, quizRunId: 'test-run', answerSaveAttemptRef: { current: false }, setAnswerSaveRetry() {},
    quizSync: { enqueue: async () => { if (guided) assert.fail('practice must not enqueue permanent rewards'); } },
    console: { warn() {} }, firstQuizTour: { active: false }, sessionReady: true, appActive: true, progressionRewardLockRef: { current: null }, answerBusyRef: { current: false }, progressionReward: null, tierCelebration: null, feedbackLevel: null, showExitConfirm: false, showGameOver: false, showTimesUp: false, trainerFlow: { blocked: false }, guided, guidedReady: true, guidedMessage: null, guidedComplete: false,
    onboarding: {}, router: { replace: () => {} }, guidedPhase: 'question', savingGuided: false, isQuizFocused: true,
    answerSequence: { current: { begin: () => ({ active: () => true, advance: () => true, wait: () => ({ then: fn => scheduled.push(() => fn(true)) }) }) } },
    guidedContinueBusyRef: { current: false }, guidedMountedRef: { current: true },
    lives: 3, timer: 30, transitioning: false, selected: null, wrongGuesses: [], score: 0,
    authState: { user: { uid: 'player' } }, auth: { currentUser: { uid: 'player' } },
    targetDog: { id: 'correct', breed: 'Beagle', coat: 'Tricolor' }, activeQuestion: { targetIndex: 0, choices: [{ id: 'correct' }] },
    answerGuardRef: { current: { question: null, correct: false, wrong: new Set() } },
    streakRef: { current: 0 }, streakSessionRef: { current: 0 },
    xpRewardRef: { current: { show(_card, { streak, bonusXP }) {
      if (bonusXP > 0) bonuses.push({ count: streak, xp: bonusXP });
    } } }, answerCardRefs: { current: new Map() },
    gridSlideX: { value: 0 }, gridOpacity: { value: 1 }, withTiming: (value, options, done) => { done?.(); return value; }, runOnJS: fn => fn, QUESTION_TRANSITION_DISTANCE: 80, QUESTION_TRANSITION_DURATION: 200, QUESTION_TRANSITION_EASING: {},
    scorePulseAnim: anim, scoreFlashAnim: anim, wrongShakeX: anim, wrongBorderOpacity: anim,
    RNAnimated: { parallel: () => animation, sequence: () => animation, timing: () => animation, delay: () => animation },
    RNEasing: { out: x => x, inOut: x => x, cubic: {}, quad: {} },
    db: {}, firestoreCollection: () => ({}), doc: () => ({ id: 'practice-answer' }),
    getGuidedAnswerResult, getGuidedQuestionMessage, getGuidedResultMessage, getStreakBonusXP,
    CORRECT_FEEDBACK_DURATION: 780, STREAK_REWARD_DURATION: 1100, hudTourRef: { current: null },
    getQuizImageSource: dog => dog.id,
    dismissTutorial() {}, triggerHaptic() {}, HAPTIC: { MEDIUM: 'medium' },
    SFX: { CORRECT: 'correct', WRONG: 'wrong', DISCOVERY: 'discovery' },
    playSoundEffect: sound => sounds.push(sound),
    setTimeout: fn => scheduled.push(fn), scheduleGuided: fn => scheduled.push(fn),
    showProgressionReward: (reward, duration, delay, done) => { discoveries.push(reward); done(); },
    saveGuidedTutorialProgress: async (uid, count) => { if (failSave) throw Error('offline'); saves.push({ uid, count }); },
    prepareNextQuestion: async () => { prepared++; return { choices: [{}, {}, {}, {}] }; },
    recordCorrectAnswer: () => assert.fail('practice must not write real answer rewards'),
    recordQuizLeaderboardResult: () => assert.fail('practice must not write leaderboard scores'),
  });
  const fields = {
    setSelected: 'selected', setWrongGuesses: 'wrongGuesses', setTransitioning: 'transitioning',
    setGuidedMessage: 'guidedMessage', setGuidedPhase: 'guidedPhase', setGuidedComplete: 'guidedComplete',
    setSavingGuided: 'savingGuided', setScore: 'score', setLives: 'lives', setTimer: 'timer',
    setCurrentStreak: 'currentStreak', setBestStreak: 'bestStreak',
  };
  Object.entries(fields).forEach(([setter, field]) => {
    context[setter] = value => { context[field] = typeof value === 'function' ? value(context[field] || 0) : value; };
  });
  for (const name of ['setPhotoRetry', 'setNewUnlock', 'setNewCoatActuallyUnlocked', 'setTimerPaused', 'setWrongToast', 'setWrongAnimatedCardId', 'setHeartPulse', 'setHeartPulseColor']) context[name] = () => {};
  context.resetAnswerStreak = () => { context.streakRef.current = 0; };
  // Simulate the already-existing pending-next effect completing its transition.
  context.setPendingNext = () => { context.answerBusyRef.current = false; context.selected = null; context.transitioning = false; context.wrongGuesses = []; context.activeQuestion = { targetIndex: 0, choices: [{ id: 'correct' }] }; };
  vm.runInContext(handlers.join('\n'), context);
  return { context, saves, bonuses, discoveries, sounds, prepared: () => prepared,
    failSave: value => { failSave = value; },
    flush: () => { while (scheduled.length) scheduled.shift()(); } };
}

(async () => {
  const h = harness();
  const c = h.context;
  c.guidedPhase = 'question';
  c.guidedMessage = getGuidedQuestionMessage(0);
  const introDemos = [];
  while (c.guidedMessage) {
    if (c.guidedMessage.demo) introDemos.push(c.guidedMessage.demo);
    await c.continueGuidedTutorial();
  }
  assert.deepEqual(introDemos, []);
  assert.equal(c.guidedPhase, 'question');
  assert.equal(h.saves.length, 0, 'Intro lessons must not advance saved question progress');
  for (let count = 0; count < 3; count++) {
    // Several wrong attempts must neither advance the question nor lose lives/streak.
    for (let attempt = 0; attempt < 3; attempt++) {
      await c.handlePick({ id: 'wrong-' + attempt }); h.flush();
      assert.equal(c.lives, 3);
      assert.equal(c.streakRef.current, count);
      assert.equal(c.selected, null, 'incorrect feedback must not reveal the correct photo');
      assert.equal(c.guidedPhase, 'retry');
      await c.continueGuidedTutorial();
      assert.equal(c.selected, null);
      assert.equal(c.activeQuestion, c.answerGuardRef.current.question, 'retry keeps the same question');
      assert(c.wrongGuesses.includes('wrong-' + attempt));
      const soundsBefore = h.sounds.length;
      await c.handlePick({ id: 'wrong-' + attempt }); h.flush();
      assert.equal(h.sounds.length, soundsBefore, 'Previously wrong choices cannot be retried');
    }
    await c.handlePick(c.targetDog); h.flush();
    assert.equal(c.streakRef.current, count + 1);
    assert.equal(c.guidedPhase, 'result');
    while (c.guidedMessage?.next) {
      const savedBefore = h.saves.length;
      await c.continueGuidedTutorial();
      assert.equal(h.saves.length, savedBefore, 'Finish all lesson pages before checkpointing');
    }
    if (count === 0) {
      h.failSave(true); await c.continueGuidedTutorial();
      assert.equal(h.prepared(), 0, 'failed checkpoint save leaves a retry action');
      assert.equal(c.guidedMessage.actionLabel, 'Retry');
      h.failSave(false);
    }
    await c.continueGuidedTutorial();
    if (count < 2) assert.equal(c.guidedMessage, null, 'next question is immediately playable');
  }
  assert.equal(c.guidedComplete, true);
  assert.equal(h.prepared(), 2, 'three questions require exactly two advances, never a fourth question');
  assert.deepEqual(h.saves.map(s => s.count), [1, 2, 3]);
  assert.deepEqual(h.bonuses, [], 'The three-question tutorial must not celebrate a streak bonus');
  assert.equal(h.discoveries.length, 1);
  assert.equal(h.discoveries[0].practice, true);
  assert.equal(h.discoveries[0].isNewBreed, true);
  assert.equal(h.sounds.filter(sound => sound === 'discovery').length, 0, 'Tutorial discovery preview must not play an unlock sound');
  assert.equal(h.sounds.filter(s => s === 'wrong').length, 9, 'reuse incorrect-answer sound');
  await c.handlePick(c.targetDog);
  assert.equal(c.streakRef.current, 3, 'completed tutorial cannot accept another answer');

  const normal = harness(false);
  normal.context.streakRef.current = 2;
  await normal.context.handlePick({ id: 'wrong' });
  assert.equal(normal.context.lives, 2, 'normal quiz still loses a life');
  assert.equal(normal.context.streakRef.current, 0, 'normal quiz still resets a streak');

  for (const wrongCount of [0, 1, 2]) {
    const attempt = harness(false);
    const q = attempt.context;
    q.catalogCoatIdsByBreed = { Beagle: ['correct'] };
    q.trainerPathConfig = { legendaryTier: { slots: [] } };
    q.shouldShowCoatFeedback = () => false;
    const writes = [];
    q.quizSync.enqueue = async value => { if (value.answer) writes.push(value.answer); };
    for (let i = 0; i < wrongCount; i++) { await q.handlePick({ id: 'wrong-' + i }); attempt.flush(); }
    // Even if React state has not caught up, the synchronous guard remembers errors.
    q.wrongGuesses = []; q.lives = 3;
    await q.handlePick(q.targetDog);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].isFirstAttempt, wrongCount === 0);
    assert.equal(q.score, 1);
    await q.handlePick(q.targetDog);
    assert.equal(writes.length, 1);
    for (let tick = 0; tick < 10; tick++) { attempt.flush(); await Promise.resolve(); }
    q.selected = null; q.transitioning = false; q.answerBusyRef.current = false; q.activeQuestion = { targetIndex: 0, choices: [{ id: 'correct' }] };
    await q.handlePick(q.targetDog);
    assert.equal(writes[1].isFirstAttempt, true, 'New question resets discovery eligibility');
  }
  for (const version of [1, 2]) {
  const resumed = harness();
  resumed.context.onboarding = { firstDiscoveryVersion: version };
  let destination;
  resumed.context.router.replace = value => { destination = value; };
  resumed.context.streakRef.current = 2;
  await resumed.context.handlePick(resumed.context.targetDog); resumed.flush();
  while (resumed.context.guidedMessage?.next) await resumed.context.continueGuidedTutorial();
  await Promise.all([resumed.context.continueGuidedTutorial(), resumed.context.continueGuidedTutorial()]);
  assert.equal(resumed.saves.length, 1, 'double-tapping Continue cannot advance twice');
  assert.equal(destination, '/first-discovery');
  assert.equal(resumed.context.guidedComplete, false);
  assert.equal(resumed.prepared(), 0, 'resuming question three must not restart the tutorial');
  }

  console.log('Guided quiz passed: unlimited same-question retries, three correct answers, discovery preview, no three-streak bonus, save retry, no permanent rewards, unchanged normal penalties.');
})().catch(error => { console.error(error); process.exitCode = 1; });
