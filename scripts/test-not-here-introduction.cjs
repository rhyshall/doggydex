const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const optionEnabled = source.match(/const explorationEnabled = (.*);/)[1];
const optionState = { guided: false, activeQuestion: { explorationEnabled: false }, trainerFlow: { tierThreeRewardsComplete: false } };
assert.equal(vm.runInNewContext(optionEnabled, optionState), false);
optionState.trainerFlow.tierThreeRewardsComplete = true;
assert.equal(vm.runInNewContext(optionEnabled, optionState), true, 'Acknowledging the unlock shows Not Here on the existing question immediately');
assert.equal(optionState.activeQuestion.explorationEnabled, false, 'The current question and its correct answer are preserved');
optionState.guided = true;
assert.equal(vm.runInNewContext(optionEnabled, optionState), false, 'Guided quizzes keep their original answer options');
assert.equal((source.match(/\{explorationEnabled \? <Pressable/g) || []).length, 2, 'Both quiz layouts use the acknowledged unlock');
const timerBody = source.match(/useEffect\(\(\) => \{\s*(if \(choices.length !== MIN_BREEDS_PER_QUESTION[\s\S]*?return \(\) => clearInterval\(interval\);)/)[1];
let ticks = 0, cleared = false, remaining = 20;
const state = {
  choices: [1, 2, 3, 4], MIN_BREEDS_PER_QUESTION: 4,
  notHereTour: { active: true }, firstQuizTour: { active: false },
  guided: false, sessionReady: true, trainerFlow: { blocked: false },
  isQuizFocused: true, appActive: true, selected: null, transitioning: false,
  progressionReward: null, rankPopupActive: false, tierCelebration: null,
  showExitConfirm: false, showGameOver: false, lives: 3, showTimesUp: false,
  timer: 20, timerPaused: false, tutorial: { active: null },
  answerBusyRef: { current: false }, progressionRewardLockRef: { current: false },
  setInterval(callback) { ticks++; callback(); return 1; },
  clearInterval() { cleared = true; }, setTimer(update) { remaining = update(remaining); },
};
const context = vm.createContext(state);
assert.equal(vm.runInContext(`(() => {${timerBody}})()`, context), undefined);
assert.equal(ticks, 0, 'No timer is created while introduction is pending, even before modal is visible');
assert.equal(remaining, 20);
state.notHereTour.active = false;
const cleanup = vm.runInContext(`(() => {${timerBody}})()`, context);
assert.equal(ticks, 1); assert.equal(remaining, 19);
cleanup(); assert(cleared);
const pickBody = source.slice(source.indexOf('async function handlePick(dog)'));
assert(pickBody.indexOf('if (notHereTour.active') < pickBody.indexOf('dismissTutorial();'), 'Answer guard precedes all answer side effects');
assert.equal((source.match(/<NotHereIntroduction /g) || []).length, 2, 'Both quiz layouts present the introduction');
assert(source.includes('!guided && notHereTutorialNeeded && activeQuestion.explorationEnabled'));
assert(source.includes('profile?.notHereTutorialCompleted !== true'));
const tutorialNeeded = source.match(/notHereTutorialNeeded=\{([^}]+)\}/)[1];
for (const trainerPathState of [
  { version: 3, pending: { phase: 'exploration' } },
  { version: 3, completedEvents: ['exploration', 'tier:3'] },
]) {
  assert.equal(vm.runInNewContext(tutorialNeeded, { profile: { trainerPathState } }), false,
    'Trainer progression owns the Not Here reward; the quiz must not show a second introduction');
}
assert.equal(vm.runInNewContext(tutorialNeeded, { profile: {} }), true, 'Legacy players retain their introduction');
assert.equal(vm.runInNewContext(tutorialNeeded, { profile: { notHereTutorialCompleted: true } }), false);
const waitingExpression = source.match(/const notHereWaitingForRewards = (.*);/)[1];
for (const phase of ['level', 'tier', 'wildcard', 'wildcard-reveal']) {
  assert.equal(vm.runInNewContext(waitingExpression, { syncState: { receipts: [{ presented: false, reward: { phase } }] } }), true,
    `Not Here waits while ${phase} is still owned by the reward receipt`);
}
assert.equal(vm.runInNewContext(waitingExpression, { syncState: { receipts: [{ presented: true }] } }), false);
assert.equal(vm.runInNewContext(waitingExpression, { syncState: { receipts: [] } }), false, 'Returning players without pending rewards can see the tutorial');
for (const tag of source.match(/<ConfirmedQuizFeedback\b[^>]*\/>/g)) {
  assert(!tag.includes('!notHereTour.active'), 'Pending tutorial must not deadlock the reward consumer');
}
for (const tag of source.match(/<CoatDiscoveryNotification\b[\s\S]*?\/\>/g)) {
  assert(!tag.includes('!notHereTour.active'), 'Discovery callbacks must be able to finish before tier rewards');
}
for (const tag of source.match(/<NotHereIntroduction\b[^>]*\/>/g)) {
  assert(tag.includes('visible={notHereVisible}'), 'Both layouts retain admitted tutorial visibility');
}
const readiness = source.match(/const notHereReady = (.*);/)[1];
assert(readiness.includes('!notHereWaitingForTierRewards'));
assert(readiness.includes('!notHereWaitingForRewards && !xpFeedbackBusy && !coatNotification'));
const admission = source.match(/useEffect\(\(\) => \{\s*(if \(!notHereTour.active\) setNotHereAdmitted\(false\);[\s\S]*?)\}, \[notHereTour.active, notHereReady\]\);/)[1];
const ownership = { notHereTour: { active: true }, notHereReady: false, admitted: false };
ownership.setNotHereAdmitted = value => { ownership.admitted = value; };
const updateAdmission = () => vm.runInNewContext(admission, ownership);
updateAdmission(); assert.equal(ownership.admitted, false, 'Earlier awards finish first');
ownership.notHereReady = true; updateAdmission(); assert.equal(ownership.admitted, true);
ownership.notHereReady = false; updateAdmission(); assert.equal(ownership.admitted, true, 'Late coat receipt cannot close the tutorial');
updateAdmission(); assert.equal(ownership.admitted, true, 'Save retry keeps presentation ownership');
ownership.notHereTour.active = false; updateAdmission(); assert.equal(ownership.admitted, false, 'Successful Got It releases the reward queue');
for (const tag of source.match(/<(?:ConfirmedQuizFeedback|CoatDiscoveryNotification)\b[^\n]+/g)) {
  assert(tag.includes('!notHereOwnsPresentation'), 'Rewards pause only after tutorial admission, avoiding a prerequisite deadlock');
}
const { hasCompletedTierThreeRewards } = require('../lib/not-here-unlock-order');
assert.equal(hasCompletedTierThreeRewards(undefined), false, 'Wait for profile hydration');
assert.equal(hasCompletedTierThreeRewards({ processedTiers: [1, 2, 3], completedEvents: ['tier:2'] }), false, 'Eligibility alone does not release Not Here');
for (const phase of ['tier', 'wildcard', 'wildcard-reveal', 'exploration']) {
  assert.equal(hasCompletedTierThreeRewards({ completedEvents: ['tier:2', 'wildcard:3'], pending: { tier: 3, phase } }), false);
}
assert.equal(hasCompletedTierThreeRewards({ completedEvents: ['wildcard:3', 'tier:3'], pending: null }), true);
assert.equal(hasCompletedTierThreeRewards({ completedEvents: ['tier:3'], pending: null }), true, 'Existing accounts retain completion');
assert(source.includes('void flushTrainerTiers().then'), 'Resume tier awards when the receipt is already gone');
const component = fs.readFileSync('components/not-here-introduction.jsx', 'utf8');
assert(component.includes('style={quizStyles.notHereButton}'));
assert(component.includes('onPress={tour.finish}'));
assert(component.includes("'Got It!'"));
console.log('PASS: first eligible question blocks timer and answers until dismissal; both layouts, saved-profile flag and original button preview wired.');
