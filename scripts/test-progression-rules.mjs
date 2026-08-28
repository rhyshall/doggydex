import assert from 'node:assert/strict';

import progressionRules from '../lib/progression-rules.js';

const {
  calculateCollectionUpdate,
  getBreedProgressRank,
  isBreedEligibleForLevel,
  xpRequiredForLevel,
} = progressionRules;

const catalog = ['golden', 'cream'];

const newBreed = calculateCollectionUpdate({
  availableCoatIds: catalog,
  answeredCoatId: 'golden',
});
assert.equal(newBreed.isNewBreed, true);
assert.deepEqual(newBreed.newlyUnlockedCoats, ['golden']);
assert.equal(newBreed.didCompleteBreed, false);

const newCoat = calculateCollectionUpdate({
  wasDiscovered: true,
  previousUnlockedCoats: ['golden'],
  availableCoatIds: ['golden', 'cream', 'red'],
  answeredCoatId: 'cream',
});
assert.equal(newCoat.isNewBreed, false);
assert.deepEqual(newCoat.newlyUnlockedCoats, ['cream']);
assert.equal(newCoat.didCompleteBreed, false);

const ownedCoat = calculateCollectionUpdate({
  wasDiscovered: true,
  previousUnlockedCoats: ['golden'],
  availableCoatIds: catalog,
  answeredCoatId: 'golden',
});
assert.deepEqual(ownedCoat.newlyUnlockedCoats, []);

const finalCoat = calculateCollectionUpdate({
  wasDiscovered: true,
  previousUnlockedCoats: ['golden'],
  availableCoatIds: catalog,
  answeredCoatId: 'cream',
});
assert.equal(finalCoat.isComplete, true);
assert.equal(finalCoat.didCompleteBreed, true);

const repeatAfterComplete = calculateCollectionUpdate({
  wasDiscovered: true,
  wasMarkedComplete: true,
  previousUnlockedCoats: catalog,
  availableCoatIds: catalog,
  answeredCoatId: 'cream',
});
assert.deepEqual(repeatAfterComplete.newlyUnlockedCoats, []);
assert.equal(repeatAfterComplete.didCompleteBreed, false);

assert.equal(isBreedEligibleForLevel(4, 3), false);
assert.equal(isBreedEligibleForLevel(4, 4), true);
assert.equal(isBreedEligibleForLevel(null, 99), false);
assert.equal(getBreedProgressRank({ progress_rank: 3 }), 3);
assert.equal(getBreedProgressRank({}), null);

assert.equal(xpRequiredForLevel(1), 250);
assert.equal(xpRequiredForLevel(2), 260);
assert.equal(xpRequiredForLevel(3), 270);
assert.equal(xpRequiredForLevel(5), 290);
assert.equal(xpRequiredForLevel(10), 340);
assert.equal(xpRequiredForLevel(20), 440);
assert.equal(xpRequiredForLevel(30), 540);
assert.equal(xpRequiredForLevel(40), 640);
assert.equal(xpRequiredForLevel(50), 740);
assert.equal(xpRequiredForLevel(60), 840);
assert.equal(xpRequiredForLevel(64), 880);

console.log('Progression rules: all requested scenarios passed.');
