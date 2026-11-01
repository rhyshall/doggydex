const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/quiz-reward-presentation.js', 'utf8').replace(/export /g, ''), context);
const { shouldShowCoatFeedback: show, discoveredCoatName: name } = context;
const coat = { newlyUnlockedCoats: ['coat-a'] };
assert.equal(show(coat), true);
for (const override of [{ isNewBreed: true }, { didCompleteBreed: true }, { duplicate: true }, { newlyUnlockedCoats: [] }]) {
  assert.equal(show({ ...coat, ...override }), false);
}
assert.deepEqual(coat.newlyUnlockedCoats, ['coat-a'], 'Visual priority never removes an awarded coat');
const variants = [{ id: 'coat-a', coatDisplayName: 'Mahogany & White', imgFilename: 'incorrect_name.jpg' }];
assert.equal(name(coat, variants), 'Mahogany & White');
assert.equal(name({ ...coat, duplicate: true }, variants), '');
assert.equal(name({ newlyUnlockedCoats: [] }, variants), '');
assert.equal(name(coat, [{ id: 'coat-a', coat: 'coat-a', imgFilename: 'mahogany_white.jpg' }]), '', 'Never infer a display name from IDs or filenames');
assert.equal(vm.runInContext('COAT_REWARD_DURATION', context), 1300);
assert.equal(vm.runInContext('STREAK_POINTS_DELAY + 530 < STREAK_REWARD_DURATION', context), true);
assert.equal(vm.runInContext('STREAK_CELEBRATION_DELAY < STREAK_POINTS_DELAY && CORRECT_FEEDBACK_DURATION === 780', context), true);
console.log('Coat metadata, duplicate suppression, discovery priority and unchanged score/streak budgets passed.');
