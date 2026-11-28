const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const start = source.indexOf('    const buildQuestion = useCallback(');
const end = source.indexOf('    const [activeQuestion', start);
const code = source.slice(start, end) + '\nbuildQuestion({commitRecent:true})';
for (const guided of [false, true]) for (const decoy of [false, true]) {
  const map = Object.fromEntries(['a','b','c','d','e'].map(id => [id, [{ id, breedId: id, coat_id: id }]]));
  const context = {
    ...require('../lib/quiz-exploration'), eligibleTier: require('../lib/trainer-path-rules').eligibleTier,
    useCallback: fn => fn, MIN_BREEDS_PER_QUESTION: Number(source.match(/MIN_BREEDS_PER_QUESTION = (\d+)/)[1]),
    catalogVariantMap: map, isQuizBreedEligible: () => true, breedProgressRankByName: {}, playerProgressLevel: 1,
    earlyBreedIds: [], ownedInRun: { current: [] }, recentBreedsRef: { current: [] }, guided,
    shuffle: items => [...items].sort(() => Math.random() - .5), pickRandomCoatForBreed: id => map[id][0],
    decoyVariants: decoy ? ['decoy'] : [], DECOY_QUESTION_CHANCE: 1, DECOY_BREED_KEY: 'decoy',
    pickNextDecoy: () => ({ id: 'decoy', breed: 'decoy' }),
  };
  for (let i = 0; i < 100; i++) {
    const result = vm.runInNewContext(code, { ...context });
    assert.equal(result.choices.length, 4);
    assert.equal(new Set(result.choices.map(c => c.id)).size, 4);
    assert.equal(result.choices.filter(c => c.breed === result.targetBreed).length, 1);
    assert.equal(result.choices[result.targetIndex].breed, result.targetBreed);
    assert.notEqual(result.targetBreed, 'decoy');
  }
}
// Exercise the actual platform style calculations at representative widths.
const styleSource = fs.readFileSync('styles/quizStyles.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export const quizStyles', 'const quizStyles');
for (const OS of ['android', 'ios', 'web']) {
  const styles = vm.runInNewContext(styleSource + '\nquizStyles', { Platform: { OS, select: options => options[OS] || options.default }, StyleSheet: { create: s => s, absoluteFillObject: {} }, DoggyDexTheme: { colors: {}, radii: {}, shadow: {} }, DOGGYDEX_ORANGE: '#FF6A00', DOGGYDEX_CORAL_RED: '#E84B4B' });
  for (const viewport of [320, 375, 390, 768]) {
    const available = Math.min(viewport - 48, styles.grid.maxWidth);
    const width = available * parseFloat(styles.cardSlot.width) / 100;
    assert(width * 2 + styles.grid.gap <= available, `${OS} ${viewport}: two columns fit`);
    assert(width * 3 + styles.grid.gap * 2 > available, `${OS}: never three columns`);
    assert.equal(styles.card.aspectRatio, 1);
  }
}
const pick = source.slice(source.indexOf('async function handlePick'), source.indexOf('async function handlePick') + 16000);
assert.equal((pick.match(/playSoundEffect\(SFX.CORRECT\)/g) || []).length, 1);
assert(pick.indexOf('playSoundEffect(SFX.CORRECT)') < pick.indexOf('await quizSync.enqueue'), 'Correct cue precedes even the local durable append');
console.log('PASS: 400 questions with one correct and three distinct distractors, optional decoys, Android/iOS/web 2x2 sizing at 320–768px, single immediate correct cue.');


const timerEffect = source.match(/useEffect\(\(\) => \{\s*if \(choices.length !== MIN_BREEDS_PER_QUESTION \|\| firstQuizTour.active \|\| guided \|\| !sessionReady[\s\S]*?\}, \[[^\]]+\]\);/)[0];
for (const active of [true, false]) {
  let ticks = 0, seconds = 30;
  vm.runInNewContext(timerEffect, { choices: [{}, {}, {}, {}], MIN_BREEDS_PER_QUESTION: 4, firstQuizTour: { active }, guided: false, sessionReady: true, trainerFlow: { blocked: false }, timer: seconds, timerPaused: false, tutorial: { active: null },
    isQuizFocused: true, appActive: true, selected: null, transitioning: false, progressionRewardLockRef: { current: null }, rankPopupActive: false, progressionReward: null, tierCelebration: null, feedbackLevel: null, showExitConfirm: false, showGameOver: false, lives: 3, showTimesUp: false, answerBusyRef: { current: false },
    useEffect: fn => fn(), setInterval: fn => { ticks++; fn(); return 1; }, clearInterval() {}, setTimer: fn => { seconds = fn(seconds); },
  });
  assert.equal(ticks, active ? 0 : 1); assert.equal(seconds, active ? 30 : 29);
}
console.log('PASS: quiz timer stays paused throughout the tour and resumes afterward.');
