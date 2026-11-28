import assert from 'node:assert/strict';

import progressionRules from '../lib/progression-rules.js';
import serverRules from '../functions/shared/lib/progression-rules.js';
import appLevels from '../lib/trainer-path-rules.js';
import serverLevels from '../functions/shared/lib/trainer-path-rules.js';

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

assert.equal(xpRequiredForLevel(1), 275);
assert.equal(xpRequiredForLevel(2), 282);
assert.equal(xpRequiredForLevel(3), 288);
assert.equal(xpRequiredForLevel(5), 301);
assert.equal(xpRequiredForLevel(10), 337);
assert.equal(xpRequiredForLevel(20), 396);
assert.equal(xpRequiredForLevel(30), 486);
assert.equal(xpRequiredForLevel(40), 576);
assert.equal(xpRequiredForLevel(50), 666);
assert.equal(xpRequiredForLevel(60), 756);
assert.equal(xpRequiredForLevel(64), 792);

for (let level = 1; level <= 10; level++) {
  const offset = level - 1;
  const oldCost = 225 + offset * 9 + Math.max(0, 25 - offset * 3);
  assert.equal(xpRequiredForLevel(level), Math.round(oldCost * 1.1));
}
assert.equal(xpRequiredForLevel(11), 315, 'Later level-up costs remain unchanged');
let threshold = 0;
for (let level = 1; level <= 300; level++) {
  assert.equal(serverRules.xpRequiredForLevel(level), xpRequiredForLevel(level));
  for (const xp of [Math.max(0, threshold - 1), threshold, threshold + 1]) {
    assert.equal(serverLevels.levelForXP(xp), appLevels.levelForXP(xp));
  }
  threshold += xpRequiredForLevel(level);
}
for (const rules of [appLevels, serverLevels]) {
  assert.equal(rules.levelForXP(3364), 11);
  assert.equal(rules.levelForXP(3365), 12);
  assert.equal(rules.levelForXP(3500), 12);
  assert.equal(rules.levelForXP(3689), 13);
}

console.log('Progression rules: all requested scenarios passed.');
