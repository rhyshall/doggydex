const assert = require('node:assert/strict');
const { getExpandableBreedIds, toggleVisibleBreedExpansion, getUnlockedTierNumbers } = require('../lib/dex-collection-controls');
const breeds = Array.from({ length: 152 }, (_, id) => ({ id, isDiscovered: true, isLocked: false, totalCoats: 3 }));
breeds[0].isLocked = true;
breeds[1].isDiscovered = false;
breeds[2].isWildcardSlot = true;
breeds[3].totalCoats = 0;
const ids = getExpandableBreedIds(breeds);
assert.equal(ids.length, 148);
const initial = new Set(['outside', 4]);
const expanded = toggleVisibleBreedExpansion(initial, ids);
assert.equal(expanded.size, 149);
assert.deepEqual([...initial], ['outside', 4], 'Do not mutate React state');
assert.deepEqual([...toggleVisibleBreedExpansion(expanded, ids)], ['outside']);
expanded.delete(5); // Individual collapse restores Expand All behavior.
assert(toggleVisibleBreedExpansion(expanded, ids).has(5));
const filtered = toggleVisibleBreedExpansion(expanded, [4, 6]);
assert(!filtered.has(4) && !filtered.has(6));
assert(filtered.has(7) && filtered.has('outside'), 'Filtered actions preserve other results');
assert.equal(toggleVisibleBreedExpansion(initial, []), initial);
const sections = [
  { sectionKey: 'a', breeds: [breeds[0], breeds[4]] },
  { sectionKey: 'b', breeds: [breeds[0]] },
  { sectionKey: 'c', isLegendary: true, breeds: [breeds[4]] },
];
assert.deepEqual([...getUnlockedTierNumbers(sections, new Map([['a', { tierNumber: 1 }], ['b', { tierNumber: 2 }], ['c', { tierNumber: 3 }]]))], [1]);
console.log('PASS: full collection bulk expansion, individual/filtered state, immutability and unlock restrictions.');
