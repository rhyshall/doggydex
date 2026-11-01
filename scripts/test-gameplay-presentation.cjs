const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const React = require('react');
const { config } = require('../lib/trainer-path-rules');
const compile = file => require('@babel/core').transformSync(fs.readFileSync(file, 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
}).code;
const ctx = vm.createContext({ React, useEffect() {}, View: 'View', ThemedText: 'Text', BreedSilhouette: 'Silhouette',
  MaterialIcons: 'Icon', StyleSheet: { create: v => v }, DoggyDexTheme: { colors: {} },
  TRAINER_CLASS_PRESENTATION: {}, playSoundEffect() {}, triggerHaptic() {}, SFX: {}, HAPTIC: {},
});
vm.runInContext(compile('components/trainer-tier-unlock-card.jsx'), ctx);
const texts = node => typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(texts).join('') : node?.props ? texts(node.props.children) : '';
for (const path of Object.keys(config.paths)) for (const tier of config.paths[path].tiers) {
  const ids = tier.entries.filter(id => config.breeds[id]);
  const tree = ctx.TrainerTierUnlockCard({ trainerClass: path, pending: { tier: tier.number, breedIds: ids, grantedIds: [] } });
  const copy = texts(tree);
  assert(copy.includes(`${ids.length} dogs are now discoverable!`));
  for (const id of ids) assert(!copy.includes(config.breeds[id].name), 'No breed identity in celebration copy');
  assert(!copy.includes('joined your DoggyDex'));
}
const home = fs.readFileSync('app/(tabs)/index.jsx', 'utf8');
const count = home.slice(home.indexOf('  const discoveredBreeds ='), home.indexOf('  const totalCatalogBreeds ='));
const counter = vm.createContext({ completionCatalog: ['a', 'b', 'c', 'd'].map(breedId => ({ breedId })),
  breedProgress: [{ id: 'a', discovered: true }, { id: 'a', discovered: true }, { id: 'b', unlockedCoats: ['one', 'two'] }, { id: 'c', discovered: false }, { id: 'd', completed: true }], toSafeKey: value => value,
});
vm.runInContext(count, counter);
assert.equal(vm.runInContext('discoveredBreeds', counter), 3, 'Unique discoveries count, availability does not; legacy coats survive');
const cacheSource = fs.readFileSync('lib/catalog-snapshots.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
let calls = 0, now = 0, fail = false;
const cache = vm.createContext({ db: {}, collection: (_, name) => name, Date: { now: () => now },
  getDocsFromServer: async name => { calls++; if (fail) throw Error('offline'); return { name }; },
});
vm.runInContext(cacheSource, cache);
(async () => {
  await Promise.all([cache.prepareQuizCatalog(), cache.prepareQuizCatalog()]);
  assert.equal(calls, 2, 'Concurrent consumers share public catalog reads');
  await cache.prepareQuizCatalog(); assert.equal(calls, 2);
  now = 61000; fail = true; await assert.rejects(cache.prepareQuizCatalog());
  fail = false; await cache.prepareQuizCatalog(); assert.equal(calls, 6, 'Failed reads are retryable');
  console.log('PASS: anonymous tier cards, accurate discoverable counts, unique discovered collection count, shared catalog cache and retry.');
})().catch(error => { console.error(error); process.exitCode = 1; });
