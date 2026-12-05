const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const pick = source.slice(source.indexOf('  async function handlePick'), source.indexOf('  const finishQuestionEntrance'));
const advance = source.slice(source.indexOf('  const finishQuestionEntrance'), source.indexOf('  const goHomeWithSpinner'));
const sequenceSource = fs.readFileSync('lib/quiz-answer-sequence.js', 'utf8').replace('export function', 'function');
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

function harness(reward = {}, networkDelay = 0) {
  let now = 0, nextTimer = 0, writes = 0, advances = 0, prepared = 0, xpAwards = 0;
  let preparedFor = null, cachedQuestion;
  const timers = new Map(), events = [], levelDone = deferred(), tierDone = deferred();
  const later = (fn, delay = 0) => { const id = ++nextTimer; timers.set(id, { fn, at: now + delay }); return id; };
  const animation = duration => ({ start: done => { if (done) later(() => done({ finished: true }), duration); }, stop() {} });
  const value = () => ({ setValue() {}, stopAnimation() {} });
  const dog = { id: 'a', breed: 'Beagle', breedId: 'beagle' };
  const ctx = vm.createContext({
    notHereQuestionLoading: false, notHereTour: { active: false }, notHereUnlockQuestion: { current: { remaining: 0 } },
    ...require('../lib/quiz-exploration'),
    console, Date: { now: () => now }, setTimeout: later, clearTimeout: id => timers.delete(id),
    modern: false, quizRunId: 'run', quizSync: { enqueue: async () => { writes++; } },
    firstQuizTour: { active: false }, sessionReady: true, isQuizFocused: true, appActive: true,
    trainerFlow: { blocked: false, celebrateLegendary: async () => true },
    guided: false, guidedMountedRef: { current: true }, targetDog: dog, activeQuestion: { targetIndex: 0, choices: [dog, { id: 'b' }, { id: 'c' }, { id: 'd' }] },
    selected: null, lives: 3, wrongGuesses: [], transitioning: false, timer: 30,
    progressionReward: null, rankPopupActive: false, tierCelebration: null, feedbackLevel: null, showExitConfirm: false, showGameOver: false, showTimesUp: false,
    answerSaveAttemptRef: { current: false }, progressionRewardLockRef: { current: null }, answerBusyRef: { current: false }, answerGuardRef: { current: {} }, streakRef: { current: 0 }, streakSessionRef: { current: 0 },
    score: 0, bestStreak: 0, questionIndex: 0, timerPaused: false, pendingNext: false,
    pendingConsumedRef: { current: false }, preparedNextQuestionRef: { current: null }, skipNextCardEntranceRef: { current: false }, questionEntranceRef: { current: null },
    auth: { currentUser: { uid: 'player' } }, db: {}, doc: () => ({ id: `answer-${writes}` }), firestoreCollection() {},
    dismissTutorial() {}, requestTutorial() {}, getStreakBonusXP: require('../lib/progression-rules').getStreakBonusXP,
    SFX: { CORRECT: 'correct', STREAK: 'streak', WRONG: 'wrong', PAGE_TURN: 'page' }, HAPTIC: {}, triggerHaptic() {},
    playSoundEffect: sound => { events.push([sound, now]); return Promise.resolve(); },
    CORRECT_FEEDBACK_DURATION: 780, STREAK_REWARD_DURATION: 1800, hudTourRef: { current: null }, MIN_BREEDS_PER_QUESTION: 4, preparingQuestionRef: { current: null }, recentBreedsRef: { current: [] }, xpRewardRef: { current: { show() {}, showCoat: () => 0 } }, answerCardRefs: { current: new Map() }, rewardAnswerAnchor: { current: null }, starterIdentity: { current: null }, getStarterBonusXP: require('../lib/progression-rules').getStarterBonusXP,
    scoreFeedbackAnimation: { current: null }, scorePulseAnim: value(), scoreFlashAnim: value(), wrongShakeX: value(), wrongBorderOpacity: value(),
    rewardMascotRef: { current: null },
    RNAnimated: {
      timing: (_, options) => ({ ...animation(options.duration), duration: options.duration }),
      sequence: steps => animation(steps.reduce((ms, step) => ms + step.duration, 0)),
      parallel: () => animation(0), delay: duration => ({ duration }),
    },
    RNEasing: { out: x => x, inOut: x => x },
    gridSlideX: { value: 0 }, gridOpacity: { value: 1 },
    QUESTION_TRANSITION_DISTANCE: 6, QUESTION_TRANSITION_DURATION: 180, QUESTION_TRANSITION_EASING: null,
    withTiming: (to, options, done) => { if (done) later(() => done(true), options.duration); return to; }, runOnJS: fn => fn,
    catalogCoatIdsByBreed: { beagle: ['a'] }, storageVariantMap: { Beagle: [dog] },
    trainerPathConfig: { legendaryTier: { slots: [] } },
    recordCorrectAnswer: async () => {
      writes++;
      if (networkDelay) await new Promise(resolve => later(resolve, networkDelay));
      return { level: 2, rankUps: [], newlyUnlockedCoats: [], ...reward };
    },
    reconcileEndgameMilestones: async () => [], shouldShowCoatFeedback: () => false,
    clearLevelUpFeedback() {}, gameOverReduceMotion: false, router: { replace() {} },
    showLevelUpFeedback: async r => { if (!r.didLevelUp) return true; events.push(['level', now]); return levelDone.promise; },
    showTierUnlocks: async r => { if (!r.tierUnlocks?.length) return true; events.push(['tier', now]); return tierDone.promise; },
    showProgressionReward: (_, __, ___, done) => { events.push(['discovery', now]); later(done, 100); },
    getQuizImageSource: () => null, toTitleCaseFromId: x => x, formatCoatLabel: x => x,
    addSessionProgressReward: () => { xpAwards++; },
    prepareNextQuestion: async () => {
      if (preparedFor !== ctx.activeQuestion) { preparedFor = ctx.activeQuestion; prepared++; cachedQuestion = { choices: [dog, { id: 'b' }, { id: 'c' }, { id: 'd' }], targetIndex: 0 }; }
      ctx.preparedNextQuestionRef.current = cachedQuestion; return cachedQuestion;
    },
    buildQuestion: () => { throw Error('Prepared question should be consumed exactly once'); },
    resetAnswerStreak: () => { ctx.streakRef.current = 0; }, useCallback: fn => fn, useEffect: fn => fn(), useLayoutEffect: fn => fn(),
  });
  for (const name of ['AnswerSaveRetry', 'PhotoRetry', 'CurrentStreak', 'Score', 'BestStreak', 'Selected', 'Transitioning', 'Timer', 'TimerPaused', 'WrongGuesses', 'Lives', 'QuestionIndex', 'NewUnlock', 'NewCoatActuallyUnlocked', 'WrongAnimatedCardId', 'HeartPulse', 'HeartPulseColor', 'PlayerProgressLevel', 'ActiveQuestion']) {
    const key = name[0].toLowerCase() + name.slice(1);
    ctx[`set${name}`] = update => { ctx[key] = typeof update === 'function' ? update(ctx[key]) : update; };
  }
  ctx.setPendingNext = next => { ctx.pendingNext = next; if (next) advances++; };
  vm.runInContext(fs.readFileSync('lib/persistence-deadline.js', 'utf8').replace('export async function', 'async function'), ctx);
  vm.runInContext(sequenceSource, ctx);
  ctx.answerSequence = { current: ctx.createQuizAnswerSequence() };
  vm.runInContext(pick, ctx);
  const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  const tick = async ms => {
    await settle(); const end = now + ms;
    while (true) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); now = next[1].at; next[1].fn(); await settle();
    }
    now = end; await settle();
  };
  return { ctx, events, dog, tick, levelDone, tierDone, now: () => now, advance: () => vm.runInContext(`(() => { ${advance} })()`, ctx), counts: () => ({ writes, advances, prepared, xpAwards }) };
}

(async () => {
  const absent = harness(), absenceSaves = [];
  absent.ctx.activeQuestion = { isAbsent: true, targetIndex: -1, targetChoice: absent.dog, choices: [{id:'b'}, {id:'c'}, {id:'d'}, {id:'e'}] };
  absent.ctx.quizSync.enqueue = async op => absenceSaves.push(op);
  absent.ctx.streakRef.current = 4;
  await absent.ctx.handlePick({ id: '__not_here__' }); await absent.tick(650);
  assert.equal(absent.ctx.score, 1); assert.equal(absent.ctx.streakRef.current, 5);
  assert.equal(absent.ctx.lives, 3); assert.equal(absent.counts().advances, 1);
  assert.equal(absenceSaves[0].kind, 'answer'); assert.equal(absenceSaves[0].trackStats, true);
  assert.equal(absenceSaves[0].answer.isAbsent, true);
  assert.equal(absenceSaves[0].answer.correctStreak, 5);
  for (const missing of [false, true]) {
    const wrongExploration = harness(), attempts = [];
    if (missing) wrongExploration.ctx.activeQuestion = { ...absent.ctx.activeQuestion };
    wrongExploration.ctx.streakRef.current = 4;
    wrongExploration.ctx.quizSync.enqueue = async op => attempts.push(op);
    await wrongExploration.ctx.handlePick({ id: missing ? 'b' : '__not_here__' });
    await wrongExploration.tick(160);
    assert.equal(wrongExploration.ctx.lives, 2); assert.equal(wrongExploration.ctx.score, 0);
    assert.equal(wrongExploration.ctx.streakRef.current, 0); assert.equal(attempts[0].kind, 'attempt');
    assert.equal(wrongExploration.ctx.activeQuestion.isAbsent === true, missing, 'Wrong answers cannot change encounter probability');
  }

  const blockedByReward = harness();
  const stalePick = blockedByReward.ctx.handlePick;
  blockedByReward.ctx.progressionRewardLockRef.current = {};
  await stalePick(blockedByReward.dog);
  await stalePick({ id: 'b' });
  assert.equal(blockedByReward.ctx.score, 0, 'Pre-render popup lock rejects a correct tap through an old handler');
  assert.equal(blockedByReward.ctx.lives, 3, 'Popup taps cannot cost lives');
  assert.equal(blockedByReward.counts().writes, 0, 'Popup taps never enqueue answers');
  blockedByReward.ctx.progressionRewardLockRef.current = null;
  await stalePick(blockedByReward.dog);
  assert.equal(blockedByReward.ctx.score, 1, 'Answers resume when the popup lock releases');
  const ordinary = harness();
  await ordinary.ctx.handlePick(ordinary.dog);
  await ordinary.ctx.handlePick({ id: 'b' });
  await ordinary.ctx.handlePick(ordinary.dog);
  assert.equal(ordinary.ctx.score, 1); assert.equal(ordinary.ctx.lives, 3);
  await ordinary.tick(649); assert.equal(ordinary.counts().advances, 0);
  await ordinary.tick(1); assert.equal(ordinary.counts().advances, 1, 'Transition starts at 650ms without Firebase');
  ordinary.advance(); ordinary.advance(); await ordinary.tick(180);
  assert.equal(ordinary.ctx.questionIndex, 1);
  assert.equal(ordinary.ctx.answerBusyRef.current, false);
  assert.equal(ordinary.ctx.timerPaused, false);
  assert.equal(ordinary.counts().writes, 1);
  assert.equal(ordinary.counts().xpAwards, 0, 'No speculative XP is added to confirmed rewards');

  const failed = harness(), attempts = [];
  failed.ctx.quizSync.enqueue = async op => { attempts.push(op); throw Error('disk full'); };
  await failed.ctx.handlePick(failed.dog); await failed.tick(1000);
  assert.equal(failed.counts().advances, 0, 'Only a LOCAL durability failure holds the answer');
  assert.equal(typeof failed.ctx.answerSaveRetry, 'function');
  failed.ctx.quizSync.enqueue = async op => { attempts.push(op); };
  const retry = failed.ctx.answerSaveRetry;
  retry(); retry(); await failed.tick(0);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].id, attempts[1].id, 'Local retry preserves the persistent answer ID');
  assert.equal(failed.ctx.score, 1);
  assert.equal(failed.counts().advances, 1);

  const wrongDisk = harness(), wrongRetries = [];
  wrongDisk.ctx.quizSync.enqueue = async op => { wrongRetries.push(op); throw Error('disk full'); };
  await wrongDisk.ctx.handlePick({ id: 'b' }); await wrongDisk.tick(1000);
  assert.equal(wrongDisk.ctx.lives, 3, 'Failed wrong-answer persistence does not allow finalization to overtake it');
  assert.equal(wrongDisk.ctx.timerPaused, true);
  assert.equal(typeof wrongDisk.ctx.answerSaveRetry, 'function');
  wrongDisk.ctx.quizSync.enqueue = async op => wrongRetries.push(op);
  await wrongDisk.ctx.answerSaveRetry(); await wrongDisk.tick(160);
  assert.equal(wrongDisk.ctx.lives, 2);
  assert.equal(wrongDisk.ctx.timerPaused, false);
  assert.equal(wrongRetries[0].id, wrongRetries[1].id, 'Wrong-answer local retry retains its permanent ID');

  const wrongAttempts = [];
  const wrong = harness(); wrong.ctx.streakRef.current = 4;
  wrong.ctx.quizSync.enqueue = async op => wrongAttempts.push(op);
  await wrong.ctx.handlePick({ id: 'b' }); await wrong.ctx.handlePick({ id: 'c' });
  assert.equal(wrongAttempts.length, 1, 'Repeated taps record one wrong attempt');
  assert.equal(wrongAttempts[0].kind, 'attempt');
  assert.equal(wrong.ctx.lives, 2); assert.equal(wrong.ctx.streakRef.current, 0); assert.equal(wrong.ctx.timer, 30);
  await wrong.tick(160); await wrong.ctx.handlePick({ id: 'b' }); assert.equal(wrong.ctx.lives, 2);
  const saved = [];
  wrong.ctx.quizSync.enqueue = async op => saved.push(op);
  await wrong.ctx.handlePick(wrong.dog); await wrong.tick(650);
  assert.equal(saved[0].answer.isFirstAttempt, false, 'A retry guess never becomes a first-attempt discovery');
  assert.equal(wrong.counts().advances, 1);

  const scoreLifecycle = harness();
  let stopped = 0;
  scoreLifecycle.ctx.scoreFeedbackAnimation.current = { stop() { stopped++; } };
  const nativeScoreTimings = [];
  const originalTiming = scoreLifecycle.ctx.RNAnimated.timing;
  scoreLifecycle.ctx.RNAnimated.timing = (value, options) => {
    if (value === scoreLifecycle.ctx.scorePulseAnim || value === scoreLifecycle.ctx.scoreFlashAnim) nativeScoreTimings.push(options);
    return originalTiming(value, options);
  };
  scoreLifecycle.ctx.scorePulseAnim.setValue = () => assert.fail('A new score must not snap an active pulse to zero');
  scoreLifecycle.ctx.scoreFlashAnim.setValue = () => assert.fail('A new score must not snap an active flash to zero');
  await scoreLifecycle.ctx.handlePick(scoreLifecycle.dog);
  assert.equal(stopped, 1, 'Stop the previous composite animation, including any delayed phase');
  assert.equal(nativeScoreTimings.length, 4);
  assert(nativeScoreTimings.every(t => t.useNativeDriver), 'Score colour and transform both animate natively');

  const animated = harness();
  animated.ctx.xpRewardRef.current.whenFinished = () => new Promise(() => {});
  await animated.ctx.handlePick(animated.dog); await animated.tick(650);
  assert.equal(animated.counts().advances, 1, 'Native animation completion is no longer a transition dependency');

  const canceled = harness();
  await canceled.ctx.handlePick(canceled.dog); canceled.ctx.answerSequence.current.cancel(); await canceled.tick(1000);
  assert.equal(canceled.counts().advances, 0);
  assert.equal(canceled.counts().writes, 1, 'Navigation cancels animation, not the durable saved answer');

  const consecutive = harness(); const queued = [];
  consecutive.ctx.modern = true;
  consecutive.ctx.currentTrainerQuiz = () => ({ id: 'server-run', selectedTrainerPath: 'sleuth' });
  consecutive.ctx.quizSync.enqueue = async op => queued.push(op);
  let answerId = 0;
  consecutive.ctx.doc = () => ({ id: 'answer-' + (++answerId) });
  // No server confirmations at all: twenty answers must still be playable.
  for (let streak = 1; streak <= 20; streak++) {
    await consecutive.ctx.handlePick(consecutive.dog);
    await consecutive.tick(650);
    consecutive.advance(); consecutive.advance(); await consecutive.tick(180);
    assert.equal(consecutive.ctx.questionIndex, streak);
    assert.equal(consecutive.ctx.score, streak);
    assert.equal(consecutive.ctx.streakRef.current, streak);
    assert.equal(consecutive.ctx.lives, 3);
    assert.equal(consecutive.ctx.timerPaused, false);
  }
  assert.equal(queued.length, 20);
  assert.equal(new Set(queued.map(op => op.id)).size, 20);
  assert(queued.every(op => op.trainerSession.id === 'server-run' && op.trackStats));
  assert.deepEqual(queued.map(op => op.answer.correctStreak), Array.from({ length: 20 }, (_, i) => i + 1));

  const tour = harness(); let tutorialSteps = 0;
  tour.ctx.firstQuizTour = { active: true, step: 1, next: () => { tutorialSteps++; } };
  for (const blocker of ['showExitConfirm', 'showGameOver', 'progressionReward', 'tierCelebration', 'rankPopupActive']) {
    tour.ctx[blocker] = true;
    await tour.ctx.handlePick(tour.dog);
    assert.equal(tutorialSteps, 0, 'Modal blocks tutorial interaction: ' + blocker);
    tour.ctx[blocker] = false;
  }
  await tour.ctx.handlePick(tour.dog);
  assert.equal(tutorialSteps, 1, 'Answer-grid tutorial remains interactive when unobstructed');
  assert.equal(tour.counts().writes, 0, 'Tutorial does not award quiz progress');

  const photos = harness(); photos.ctx.prepareNextQuestion = async () => null;
  await photos.ctx.handlePick(photos.dog); await photos.tick(650);
  assert.equal(photos.counts().advances, 0); assert.equal(typeof photos.ctx.photoRetry, 'function');
  photos.ctx.prepareNextQuestion = async () => {
    const next = { choices: [photos.dog, { id: 'b' }, { id: 'c' }, { id: 'd' }], targetIndex: 0 };
    photos.ctx.preparedNextQuestionRef.current = next; return next;
  };
  photos.ctx.photoRetry(); await photos.tick(0); photos.advance(); await photos.tick(180);
  assert.equal(photos.counts().writes, 1, 'Photo retry never resaves an answer');
  assert.equal(photos.counts().advances, 1);
  console.log('PASS: actual quiz handler advances at 650ms with zero server confirmations; rapid taps, disk retry, wrong guesses, streaks, session capture, cancellation and photo retry preserved.');
})().catch(error => { console.error(error); process.exitCode = 1; });
