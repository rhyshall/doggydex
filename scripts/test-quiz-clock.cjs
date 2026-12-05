const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const countdown = source.match(/useEffect\(\(\) => \{\s*if \(choices.length !== MIN_BREEDS_PER_QUESTION \|\| notHereTour.active \|\| firstQuizTour.active \|\| guided \|\| !sessionReady[\s\S]*?\}, \[[^\]]+\]\);/)[0];
const defaults = {
  notHereTour: { active: false },
  rankPopupActive: false, choices: [{}, {}, {}, {}], MIN_BREEDS_PER_QUESTION: 4,
  firstQuizTour: { active: false }, guided: false, sessionReady: true, trainerFlow: { blocked: false },
  isQuizFocused: true, appActive: true, selected: null, transitioning: false, progressionReward: null,
  tierCelebration: null, feedbackLevel: null, showExitConfirm: false, showGameOver: false,
  lives: 3, showTimesUp: false, timer: 30, timerPaused: false, tutorial: { active: null },
  progressionRewardLockRef: { current: null }, answerBusyRef: { current: false },
};
for (const blocked of [
  { choices: [] }, { sessionReady: false }, { notHereTour: { active: true } },
  { trainerFlow: { blocked: true } }, { isQuizFocused: false }, { appActive: false },
  { selected: {} }, { transitioning: true }, { progressionReward: {} }, { tierCelebration: {} },
  { showExitConfirm: true }, { showGameOver: true }, { lives: 0 },
  { progressionRewardLockRef: { current: {} } }, { showTimesUp: true }, { timerPaused: true }, { answerBusyRef: { current: true } },
]) {
  let seconds = 30;
  const ctx = { ...defaults, ...blocked, useEffect: fn => fn(), clearInterval() {}, setInterval: fn => fn(), setTimer: fn => { seconds = fn(seconds); } };
  vm.runInNewContext(countdown, ctx);
  assert.equal(seconds, 30, JSON.stringify(blocked));
  Object.assign(ctx, defaults);
  vm.runInNewContext(countdown, ctx);
  assert.equal(seconds, 29, 'Resume one tick after all blockers clear');
}
{
  let seconds = 30;
  vm.runInNewContext(countdown, { ...defaults, feedbackLevel: 12, useEffect: fn => fn(), clearInterval() {}, setInterval: fn => fn(), setTimer: fn => { seconds = fn(seconds); } });
  assert.equal(seconds, 29, 'The speech bubble never pauses the quiz clock');
}
const start = source.indexOf('    // Every timeout owns its timers.'), end = source.indexOf('  // (moved above)', start);
const timeoutEffect = source.slice(start, end);
let now = 0, id = 0, cleanup, seconds = 0, lives = 3, decrements = 0;
const timers = new Map();
const ctx = vm.createContext({
  activeQuestion: {}, timer: 0, choices: [{}], targetIndex: 0, livesRef: { current: lives }, timeoutSoundPlayedRef: { current: false },
  streakSessionRef: { current: 0 }, guidedMountedRef: { current: true }, timeoutCleanupRef: { current: null },
  useEffect: fn => { cleanup = fn(); },
  setTimeout: (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id; }, clearTimeout: id => timers.delete(id),
  setLives: value => { assert.equal(typeof value, 'number', 'No effects hidden inside an updater'); lives = value; ctx.livesRef.current = value; decrements++; },
  setTimer: value => { seconds = value; }, setHeartPulse() {}, setHeartPulseColor() {}, setShowTimesUp() {},
  timesUpAnim: { setValue() {}, stopAnimation() {} }, RNAnimated: { timing: () => ({ start() {} }) },
  SFX: {}, HAPTIC: {}, playSoundEffect() {}, triggerHaptic() {},
});
function tick(ms) {
  const end = now + ms;
  while (true) {
    const next = [...timers].filter(([, item]) => item.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
    if (!next) break;
    timers.delete(next[0]); now = next[1].at; next[1].fn();
  }
  now = end;
}
vm.runInContext(timeoutEffect, ctx); cleanup(); // React strict-effect replay.
vm.runInContext(timeoutEffect, ctx); tick(3350);
assert.equal(lives, 2); assert.equal(decrements, 1); assert.equal(seconds, 30);
cleanup(); vm.runInContext(timeoutEffect, ctx); tick(1000); cleanup(); tick(5000);
assert.equal(decrements, 1, 'Restart/unmount cancels pending life loss and reset');
vm.runInContext(timeoutEffect, ctx);
const staleCallbacks = [...timers.values()].map(item => item.fn);
ctx.timeoutCleanupRef.current();
ctx.streakSessionRef.current++;
ctx.timer = 30;
vm.runInContext(timeoutEffect, ctx);
for (const callback of staleCallbacks) callback();
tick(5000);
assert.equal(decrements, 1, 'Even already queued callbacks from the previous run cannot remove a new life');
assert.equal(seconds, 30, 'Replay keeps its fresh timer');
console.log('Quiz clock: all reward/transition/background blockers, synchronous tap race, resume, timeout replay and cancellation passed.');
