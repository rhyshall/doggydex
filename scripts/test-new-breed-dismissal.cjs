const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const start = source.indexOf('  const showProgressionReward = useCallback(');
const end = source.indexOf('\n  const presentStarterBonus', start);
let timers, displayed, dismissible, completed;
const ref = () => ({ current: null });
let holdAnimations = false;
const pendingAnimations = [];
const animation = () => ({ start: callback => { if (holdAnimations) pendingAnimations.push(callback); else callback?.({ finished: true }); } });
const animatedValue = { setValue() {} };
const context = vm.createContext({
  useCallback: fn => fn, progressionRewardLockRef: ref(),
  progressionRewardTimeoutRef: ref(), progressionRewardDelayRef: ref(), progressionRewardDismissRef: ref(),
  progressionRewardSequenceTimeoutsRef: { current: [] },
  setCanDismissProgressionReward: value => { dismissible = value; },
  setProgressionReward: value => { displayed = value; },
  unlockToastOpacity: animatedValue, unlockToastTranslateY: animatedValue, unlockToastScale: animatedValue,
  RNAnimated: { parallel: animation, sequence: animation, timing: animation, spring: animation },
  RNEasing: { in: x => x, out: x => x, cubic: 0 },
  triggerHaptic() {}, HAPTIC: {},
  getUnlockRewardType: reward => reward.rewardKind,
  setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
});
vm.runInContext(source.slice(start, end) + '\nthis.show = showProgressionReward;', context);
for (const reward of [
  { isNewBreed: true },
  { isNewBreed: true, practice: true },
  { isNewBreed: true, newlyUnlockedCoats: ['coat'] },
  { isNewBreed: true, didCompleteBreed: true },
  { isNewBreed: true, rankUps: [{ minLevel: 5 }] },
]) {
  timers = []; completed = 0; displayed = null;
  context.show(reward, undefined, 0, () => completed++);
  assert(context.progressionRewardLockRef.current, 'Input locks before the reveal timer and React render');
  timers.shift()();
  assert(displayed);
  assert(dismissible);
  assert.equal(timers.length, 0, 'New breeds must never schedule automatic dismissal');
  assert.equal(completed, 0, 'Reward queue waits for the player');
  const tap = context.progressionRewardDismissRef.current;
  tap(); tap();
  assert.equal(displayed, null);
  assert.equal(context.progressionRewardLockRef.current, null, 'Input resumes after dismissal finishes');
  assert.equal(completed, 1, 'Repeated taps advance the queue only once');
}
timers = [];
context.show({ newlyUnlockedCoats: ['coat'] }, 1300, 0);
timers.shift()();
assert.equal(timers.length, 1, 'Coat-only rewards keep their existing timed dismissal');
timers = [];
context.show({ isNewBreed: true }, undefined, 0);
timers.shift()();
holdAnimations = true;
context.progressionRewardDismissRef.current();
assert(context.progressionRewardLockRef.current, 'Input stays locked throughout the exit animation');
const oldExit = pendingAnimations.shift();
context.show({ isNewBreed: true }, undefined, 0);
const nextLock = context.progressionRewardLockRef.current;
oldExit({ finished: true });
assert.equal(context.progressionRewardLockRef.current, nextLock, 'An old exit cannot unlock a replacement popup');
holdAnimations = false;
timers.shift()();
context.progressionRewardDismissRef.current();
assert.equal(context.progressionRewardLockRef.current, null);
console.log('New breed rewards wait for a tap; repeated taps are safe; coat-only timing is unchanged.');
