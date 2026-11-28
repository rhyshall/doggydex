const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
require('node:child_process').execFileSync(process.execPath, ['scripts/build-breed-phonetics.cjs', '--check'], { stdio: 'inherit' });
const phonetics = require('../data/breed-phonetics.json');
assert.equal(Object.keys(phonetics).length, 152);
for (const slot of require('../data/trainer-paths-v3.json').legendaryTier.slots) assert(phonetics[slot.breedId], `Legendary pronunciation: ${slot.breedId}`);
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/phonetic-preference-store.js', 'utf8').replace(/export /g, ''), context);
const create = context.createPhoneticPreferenceStore;
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
async function run() {
  const saved = new Map();
  const storage = { getItem: async key => saved.get(key), setItem: async (key, value) => saved.set(key, value) };
  saved.set('doggydex:show-breed-pronunciations:v1:player', 'true');
  const freshKey = context.phoneticPreferenceKey('player');
  const fresh = create(storage, freshKey);
  await fresh.initialize();
  assert.equal(fresh.getSnapshot(), false, 'Old enabled preference must not opt in after the reset');
  await fresh.setEnabled(true);
  const optedIn = create(storage, freshKey);
  await optedIn.initialize();
  assert.equal(optedIn.getSnapshot(), true, 'A new explicit Settings choice persists');
  await optedIn.setEnabled(false);
  const optedOut = create(storage, freshKey);
  await optedOut.initialize();
  assert.equal(optedOut.getSnapshot(), false, 'Explicit OFF persists across launches');
  const store = create(storage, 'player');
  assert.equal(store.getSnapshot(), false);
  await store.initialize();
  let updates = 0;
  const unsubscribe = store.subscribe(() => updates++);
  const write = store.setEnabled(true);
  assert.equal(store.getSnapshot(), true, 'Immediate change before storage finishes');
  await write;
  const reloaded = create(storage, 'player');
  await reloaded.initialize();
  assert.equal(reloaded.getSnapshot(), true, 'Survives recreation');
  await Promise.all([store.setEnabled(false), store.setEnabled(true), store.setEnabled(false)]);
  assert.equal(saved.get('player'), 'false');
  assert.equal(updates, 4);
  unsubscribe();
  const other = create(storage, 'other-player');
  await other.initialize();
  assert.equal(other.getSnapshot(), false);
  let hydrate;
  const racing = create({ ...storage, getItem: () => new Promise(resolve => { hydrate = resolve; }) }, 'race');
  const loading = racing.initialize();
  const choice = racing.setEnabled(true);
  hydrate('false');
  await Promise.all([loading, choice]);
  assert.equal(racing.getSnapshot(), true, 'Late hydration cannot overwrite a tap');
  const failing = create({ getItem: async () => 'false', setItem: async () => { throw Error('disk full'); } }, 'failure');
  await failing.initialize();
  await Promise.allSettled([failing.setEnabled(true), failing.setEnabled(false), failing.setEnabled(true)]);
  assert.equal(failing.getSnapshot(), false, 'Failed rapid writes restore the persisted choice');
  await tick();

  let enabled = false;
  const React = { Fragment: 'Fragment', createElement: (type, props, ...children) => typeof type === 'function' ? type({ ...props, children }) : ({ type, props, children }) };
  const bindings = { React, phonetics, StyleSheet: { create: value => value }, ThemedText: 'Text', View: 'View', Platform: { OS: 'android' }, useRef: value => ({ current: value }), useState: value => [value, () => {}], useBreedPhonetics: () => [enabled], BreedPronunciationButton: props => ({ type: 'Speaker', props }) };
  const ui = vm.createContext(bindings);
  for (const file of ['components/breed-phonetic.jsx', 'components/breed-pronunciation-heading.jsx', 'components/quiz-breed-prompt.jsx']) {
    const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: { ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); } } })] });
    vm.runInContext(code, ui);
  }
  for (const show of [false, true]) {
    enabled = show;
    const tree = ui.QuizBreedPrompt({ breedId: 'chihuahua', name: 'Chihuahua', active: true });
    const json = JSON.stringify(tree);
    assert.equal(json.includes('chih-WAH-wah'), show);
    assert(json.includes('Speaker'), 'Speaker remains present with either setting');
    const rows = tree.children.filter(child => child && child.type === 'View');
    assert.equal(rows.length, show ? 2 : 1, 'No empty pronunciation row when disabled');
    const speakerRow = rows.find(row => row.children.some(child => child?.type === 'Speaker'));
    assert.equal(speakerRow, rows[show ? 1 : 0], 'Speaker shares the appropriate text row');
    assert(speakerRow.children.some(child => child?.type === 'Text'), 'Speaker is never alone');
  }
  enabled = true;
  const onboardingPrompt = JSON.stringify(ui.QuizBreedPrompt({ breedId: 'chihuahua', name: 'Chihuahua', active: true, onboarding: true }));
  assert(!onboardingPrompt.includes('chih-WAH-wah'), 'Onboarding hides phonetics even with the preference enabled');
  assert(onboardingPrompt.includes('Speaker'), 'Existing audio remains available');
  for (const breedId of Object.keys(phonetics)) {
    const label = ui.BreedPhonetic({ breedId });
    assert.equal(label.props.numberOfLines, undefined, 'Long names may wrap without truncation');
    assert.equal(label.children[0], phonetics[breedId]);
  }
  assert.equal(ui.BreedPhonetic({ breedId: 'unknown' }), null, 'Never guess an unknown pronunciation');
  console.log('Phonetics passed: complete roster, persistence, immediate updates, account isolation, races, failures, quiz toggle, speaker preservation and wrapping.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
