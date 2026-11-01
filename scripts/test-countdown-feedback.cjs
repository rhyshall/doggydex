const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../app/quiz.js'), 'utf8');
const start = source.indexOf('  const previousWarningTimerRef');
const effectStart = source.indexOf('  useEffect(', start);
const end = source.indexOf('\n  useEffect(', effectStart + 1);
const effect = source.slice(effectStart, end);
const timeout = source.match(/if \(!timeoutSoundPlayedRef.current\) \{([\s\S]*?)\n\s*\}/)[0];
const defaults = {
  guided: false, timerPaused: false, tutorial: { active: null }, isQuizFocused: true,
  selected: null, transitioning: false, lives: 3, showGameOver: false, showExitConfirm: false,
  progressionReward: null, tierCelebration: null, gameOverReduceMotion: false,
};
let sounds = [], haptics = [], pulses = [], soundEnabled = true, hapticsEnabled = true;
const context = vm.createContext({ firstQuizTour: { active: false },
  ...defaults, timer: 30, previousWarningTimerRef: { current: 30 }, timeoutSoundPlayedRef: { current: false },
  countdownScale: { setValue() {} }, useEffect: callback => callback(),
  RNAnimated: {
    timing: (_, options) => options,
    sequence: steps => ({ start: () => pulses.push(steps), stop() {} }),
  },
  SFX: { TIMER_WARNING: 'warning', COUNTDOWN_TICK: 'tick', TIMES_UP: 'timeout' },
  HAPTIC: { LIGHT: 'light', HEAVY: 'heavy' },
  playSoundEffect: sound => { if (soundEnabled) sounds.push([context.timer, sound]); },
  triggerHaptic: haptic => { if (hapticsEnabled) haptics.push([context.timer, haptic]); },
});
function run(seconds, repeats = 1) {
  context.timer = seconds;
  for (let i = 0; i < repeats; i++) {
    vm.runInContext(effect, context);
    if (seconds === 0) vm.runInContext(timeout, context);
    else context.timeoutSoundPlayedRef.current = false;
  }
}
const expectedSounds = [[10, 'warning'], ...[5, 4, 3, 2, 1].map(t => [t, 'tick']), [0, 'timeout']];
const expectedHaptics = [[10, 'light'], [5, 'light'], [0, 'heavy']];
for (const settings of [[true, true], [false, true], [true, false], [false, false]]) {
  [soundEnabled, hapticsEnabled] = settings;
  sounds = []; haptics = []; pulses = [];
  for (let seconds = 30; seconds >= 0; seconds--) run(seconds, 4);
  assert.deepEqual(sounds, soundEnabled ? expectedSounds : []);
  assert.deepEqual(haptics, hapticsEnabled ? expectedHaptics : []);
  assert.equal(pulses.length, 5, 'Visual pulses remain independent of settings');
  assert(pulses.every(steps => steps[0].toValue === 1.03 && steps[1].toValue === 1));
}
soundEnabled = true; hapticsEnabled = true;
for (const blocked of [{ guided: true }, { timerPaused: true }, { tutorial: { active: 'hint' } },
  { isQuizFocused: false }, { selected: {} }, { transitioning: true }, { lives: 0 },
  { showGameOver: true }, { showExitConfirm: true }, { progressionReward: {} }, { tierCelebration: {} }]) {
  sounds = []; haptics = [];
  Object.assign(context, defaults); run(30);
  Object.assign(context, blocked); run(10); run(5);
  Object.assign(context, defaults); run(5, 3);
  assert.deepEqual(sounds, []); assert.deepEqual(haptics, []);
}
Object.assign(context, defaults, { gameOverReduceMotion: true });
sounds = []; haptics = []; pulses = [];
for (let seconds = 30; seconds >= 0; seconds--) run(seconds);
assert.deepEqual(sounds, expectedSounds); assert.deepEqual(haptics, expectedHaptics);
assert.equal(pulses.length, 0, 'Reduced motion disables pulse, not feedback');
console.log('Countdown sequence, re-render deduplication, timer resets, independent settings dispatch, blocked/resume behavior, and reduced motion passed.');
