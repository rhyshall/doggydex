const assert = require('node:assert/strict');
const { STARTER_POOL, OPENING_ROUNDS, getStarterCategory, getDiscoveryRarity, drawOpeningCards } = require('../lib/opening-discovery-rules');
const starters = Object.values(STARTER_POOL).flat();
assert.equal(new Set(starters).size, 12);
assert.equal(getStarterCategory('rottweiler'), 'sleuth');
assert.equal(getStarterCategory('unknown'), null);
assert.deepEqual(OPENING_ROUNDS, [1, 1, 1, 2, 2, 3, 'wild', 'wild', 'wild']);
const catalog = Array.from({ length: 15 }, (_, index) => Array.from({ length: 12 }, (_, dog) => ({ id: `tier${index + 1}-dog${dog}`, tier: index + 1 }))).flat();
catalog.push(...starters.map(id => ({ id, tier: 1 })));
let seed = 41;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const discovered = [starters[0]];
for (let round = 0; round < 9; round++) {
  const cards = drawOpeningCards(catalog, round, discovered, random);
  assert.equal(new Set(cards).size, 3);
  cards.forEach(id => {
    assert(!discovered.includes(id));
    assert(!starters.includes(id));
    if (round < 6) assert.equal(catalog.find(breed => breed.id === id).tier, OPENING_ROUNDS[round]);
  });
  discovered.push(cards[0]);
}
assert.equal(new Set(discovered).size, 10);
const counts = { common: 0, uncommon: 0, rare: 0, 'ultra-rare': 0 };
for (let draw = 0; draw < 20000; draw++) {
  const id = drawOpeningCards(catalog, 6, [], random)[0];
  counts[getDiscoveryRarity(catalog.find(breed => breed.id === id).tier)]++;
}
for (const [rarity, rate] of Object.entries({ common: .5, uncommon: .3, rare: .15, 'ultra-rare': .05 })) {
  assert(Math.abs(counts[rarity] / 20000 - rate) < .015, `${rarity} follows band weights rather than breed counts`);
}
const exhausted = catalog.filter(breed => breed.tier === 15);
assert.equal(drawOpeningCards(exhausted, 8, [], random).length, 3);
assert.throws(() => drawOpeningCards(exhausted.slice(0, 2), 8), /Not enough/);
assert.throws(() => drawOpeningCards(catalog, 9), /Invalid/);
console.log('Opening discovery rules passed: starter exclusions, nine rounds, uniqueness, rarity weights, exhausted pools.');
