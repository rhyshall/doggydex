const assert = require('node:assert/strict');
const { classCardIds, classCardRarity } = require('../lib/onboarding-class-cards');
const { config, openingPool, transition } = require('../lib/trainer-path-rules');
for (const path of Object.keys(config.paths)) {
  const pool = openingPool(path, 'future', []);
  // Every eligible breed can appear in the nine-card sample of a shuffled offer.
  for (const id of pool) assert(classCardIds([id, ...pool.filter(other => other !== id)]).includes(id));
  const cards = classCardIds(pool);
  assert.equal(cards.length, 9);
  assert.equal(new Set(cards).size, 9);
  const picks = [cards[8], cards[2], cards[5]];
  let profile = { selectedTrainerPath: path, trainerPathState: {
    version: 3, progressionRevision: 2, revision: 0, stage: 'pick', phase: 'future', round: 3,
    offer: { breedIds: pool }, choiceTarget: 3, selections: [], processedTiers: [1], completedEvents: [], chosenWildcards: [],
  } };
  const progress = {};
  function act(type, extra = {}) {
    const action = { type, revision: profile.trainerPathState.revision, ...extra };
    const result = transition(profile, progress, action);
    assert(result);
    result.grants.forEach(id => { assert(!progress[id]); progress[id] = { discovered: true }; });
    profile = { ...profile, ...result.patch };
    assert.equal(transition(profile, progress, action), null, 'Retries cannot grant duplicates');
  }
  for (const id of picks) {
    act('pick', { slot: pool.indexOf(id) });
    assert.deepEqual(classCardIds(pool, Object.keys(progress)), cards, 'Cards remain stable after selections');
    act('continue');
  }
  assert.equal(profile.trainerPathState.stage, 'summary');
  assert.equal(Object.keys(progress).length, 3);
  const legacy = classCardIds(pool, [pool.at(-1)]);
  assert.equal(legacy.length, 9);
  assert(legacy.includes(pool.at(-1)), 'Resuming older offers preserves selections');
}
assert.equal(classCardRarity(9), 'Rare!');
assert.equal(classCardRarity(10), 'Rare!');
assert.equal(classCardRarity(11), 'Rare!');
assert.equal(classCardRarity(12), 'Ultra Rare!');
assert.equal(classCardRarity(13), 'Ultra Rare!');
for (const tier of [14, 15, 16]) assert.equal(classCardRarity(tier), 'Ultra Rare!');
for (const tier of [null, 1, 8, 17, 12.5, '14']) assert.equal(classCardRarity(tier), null);
console.log('Class selection passed: nine unique cards, full pool eligibility, stable resume, three authoritative grants, retry safety, rarity tiers.');

// Exercise the rendered reveal feedback, especially the third-pick completion state.
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { breedTier } = require('../lib/trainer-path-rules');
const source = babel.transformSync(fs.readFileSync('components/onboarding-class-cards.jsx', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); },
    ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
}).code;
const copy = node => typeof node === 'string' ? node : (node?.children || []).flat(Infinity).map(copy).join('');
for (const path of Object.keys(config.paths)) {
  const ids = openingPool(path, 'future', []);
  const catalog = Object.fromEntries(ids.map(id => [id, { name: config.breeds[id].name }]));
  for (const tier of [9, 10, 11, 12, 13, 14, 15, 16]) {
    const id = ids.find(id => breedTier(path, id) === tier);
    // Some late tiers contain only other trainer classes and are not in this pool.
    if (!id) continue;
    for (const count of [1, 2, 3]) {
      for (const flipped of [false, true]) {
        const effects = [], delays = [];
        const context = vm.createContext({
          React: { createElement: (type, props, ...children) => ({ type, props, children }) },
          useState: () => [flipped ? id : null, () => {}], useRef: current => ({ current }), useEffect: effect => effects.push(effect),
          setTimeout: (callback, delay) => { delays.push(delay); return 1; }, clearTimeout() {},
          breedTier, classCardIds, classCardRarity,
          View: 'View', Pressable: 'Button', BreedPhonetic: () => null, ThemedText: 'Text', MaterialIcons: 'Icon',
          TrainerCardGrid: 'Grid', DiscoveryCompletion: 'Completion', StyleSheet: { create: x => x },
        });
        vm.runInContext(source, context);
        const tree = context.OnboardingClassCards({ ids, catalog, selectedIds: [...ids.filter(other => other !== id).slice(0, count - 1), id], revealId: id, target: 3, path, busy: false });
        effects.forEach(effect => effect());
        const rarity = classCardRarity(tier);
        assert.deepEqual(delays, flipped && count < 3 ? [rarity ? 2400 : 1200] : [], 'Status remains longer after flip; final Continue has no timer');
        if (count === 3) assert(!copy(tree).includes(catalog[id].name), 'Completed selections do not repeat a breed name below the grid');
        else if (rarity && flipped) assert(copy(tree).includes(rarity + ' ' + catalog[id].name), 'Rarity and breed appear during unfinished picks');
        else assert(!copy(tree).includes('Rare!'), 'No rarity is shown before the flip or for other tiers');
        assert.equal(tree.children.flat().some(n => n?.type === 'Completion'), flipped && count === 3);
      }
    }
  }
}
console.log('PASS: rarity reveal feedback across all trainer paths, picks 1?3, tiers 9?16, and hidden pre-flip states.');
