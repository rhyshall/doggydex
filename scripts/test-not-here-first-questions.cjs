const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const start = source.indexOf('    // Answer handoff may already');
const end = source.indexOf('notHerePhotoAttempt]);', start) + 'notHerePhotoAttempt]);'.length;
const effect = source.slice(start, end);
let cleanup, loads = 0;
const state = {
  guided: false, trainerFlow: { tierThreeRewardsComplete: true, blocked: true },
  notHereUnlockQuestion: { current: { remaining: 2 } },
  activeQuestion: { choices: [1, 2, 3, 4] }, selected: null, transitioning: false,
  isQuizFocused: true, playerProgressLevel: 4, notHerePhotoAttempt: 0,
  preparingQuestionRef: { current: {} }, preparedNextQuestionRef: { current: {} },
  useEffect: fn => { cleanup = fn(); },
  setNotHereQuestionLoading: value => { state.loading = value; },
  setTimer() {}, setPhotoRetry() {},
  buildQuestion: options => {
    assert.equal(options.forceNotHere, true);
    assert.equal(options.playerLevel, 5);
    return { choices: [1, 2, 3, 4], isAbsent: true, isNotHereIntroduction: true };
  },
  preloadQuestionImages: async question => { loads++; return question; },
  setActiveQuestion: question => { state.activeQuestion = question; },
};
(async () => {
  vm.runInNewContext(effect, state);
  assert.equal(loads, 0, 'Do not replace photos while the unlock reward owns the screen');
  state.trainerFlow.blocked = false;
  vm.runInNewContext(effect, state);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.activeQuestion.isAbsent, true, 'The question already advanced behind the modal becomes Not Here');
  assert.equal(state.notHereUnlockQuestion.current.remaining, 1);
  assert.equal(state.loading, false, 'Decoded questions release the answer-button loading lock');
  cleanup();
  vm.runInNewContext(effect, state);
  assert.equal(loads, 1, 'Rerendering the first forced question does not consume the second');
  const consume = source.match(/if \(nextQuestion.isNotHereIntroduction\) notHereUnlockQuestion.current.remaining = .*;/)[0];
  vm.runInNewContext(consume, { ...state, nextQuestion: { isNotHereIntroduction: true } });
  assert.equal(state.notHereUnlockQuestion.current.remaining, 0, 'Presenting the second forced question exhausts the override');
  state.activeQuestion = { choices: [1, 2, 3, 4] };
  vm.runInNewContext(effect, state);
  assert.equal(loads, 1, 'Later normal questions remain unchanged');
  state.notHereUnlockQuestion.current.remaining = 2;
  let finishLoading;
  state.preloadQuestionImages = () => new Promise(resolve => { finishLoading = resolve; });
  vm.runInNewContext(effect, state);
  assert.equal(state.loading, true);
  cleanup();
  assert.equal(state.loading, false, 'Interrupted loading must not leave answers disabled');
  finishLoading({ choices: [1, 2, 3, 4], isAbsent: true, isNotHereIntroduction: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.notHereUnlockQuestion.current.remaining, 2, 'Cancelled work does not consume forced questions');
  assert.equal(state.activeQuestion.isAbsent, undefined, 'A late cancelled load cannot replace the question');
  console.log('PASS: delayed unlock, current-question replacement, exactly two forced questions and no rerender consumption.');
})().catch(error => { console.error(error); process.exitCode = 1; });
