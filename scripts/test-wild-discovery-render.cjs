const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost' });
global.window = dom.window;
global.document = dom.window.document;
global.ShadowRoot = dom.window.ShadowRoot;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const rn = require('react-native-web');
const babel = require('@babel/core');
const rules = require('../lib/opening-discovery-rules');
const catalog = Object.fromEntries('abcdefghij'.split('').map(id => [id, { id, name: `Dog ${id}`, tier: 1, coats: [{ id: `${id}-coat`, filename: `${id}.jpg` }] }]));
for (const id of Object.values(rules.STARTER_POOL).flat()) catalog[id] = { id, name: id, coats: [{ id: `${id}-coat`, filename: `${id}.jpg` }] };
let reduced = false;
const preloads = [];
const common = {
  React, ...React, ...rn, setTimeout, clearTimeout,
  ThemedText: rn.Text, MaterialIcons: ({ name }) => React.createElement('span', { 'data-icon': name }),
  Image: Object.assign(({ source }) => React.createElement('img', { src: source }), { loadAsync: async source => { preloads.push(source); return `decoded-${source}`; } }),
  getLocalImgAsset: file => file, useReducedMotion: () => reduced,
};
function load(file, bindings, exports) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
      ImportDeclaration(p) { p.remove(); },
      ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
    } })],
  });
  const context = vm.createContext({ ...common, ...bindings });
  vm.runInContext(code, context);
  return vm.runInContext(`({${exports}})`, context);
}
Object.assign(common, load('lib/trainer-class-presentation.js', {}, 'TRAINER_CLASS_PRESENTATION'));
const cards = load('components/discovery-cards.jsx', {}, 'DiscoveryCards, RARITY_LABELS, RARITY_COLORS');
const hook = load('hooks/use-wild-discovery-reveal.js', {}, 'useWildDiscoveryReveal, getDiscoveryPacing');
const saves = [];
const navigation = [];
let saveHandler = async () => ({});
const { OpeningDiscoveryScreen, enterWildCards } = load('components/opening-discovery-screen.jsx', {
  DoggyDexTheme: { colors: { primary: '#FF6A00' } }, ...cards, ...hook, ...rules, baseTiers: { breeds: {} }, dogBreedsData: { breeds: Array(136) },
  useRouter: () => ({ replace: route => navigation.push(route) }), useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
  loadFirstDiscoveryCatalog: async () => catalog, advanceOpeningDiscovery: async (...args) => { saves.push(args); return saveHandler(...args); },
  playTouchSound: () => {}, CelebrationConfetti: () => null,
  FirstDiscoveryCelebration: ({ breed, imageSource }) => React.createElement('div', { 'data-reward': breed.id, 'data-image': imageSource }),
}, 'OpeningDiscoveryScreen, enterWildCards');
const root = createRoot(document.getElementById('root'));
const pause = ms => React.act(() => new Promise(resolve => setTimeout(resolve, ms)));
const profile = (round, stage, slot) => ({ starterCategory: 'sleuth', firstDiscoverySetup: {
  round, stage, selectedSlot: slot, offer: { breedIds: ['a', 'b', 'c'], clueSlot: null },
  selections: stage === 'pick' ? [] : [{ breedId: ['a', 'b', 'c'][slot], coatId: 'coat', rarity: 'common' }],
} });
const render = (round, stage, slot) => React.act(async () => root.render(React.createElement(OpeningDiscoveryScreen, { user: { uid: 'test' }, profile: profile(round, stage, slot) })));
async function run() {
  for (const motion of [false, true]) {
    reduced = motion;
    for (const round of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      const slot = round % 3;
      await render(round, 'pick', slot);
      assert.equal(document.querySelectorAll('img').length, 0);
      const mysteryCards = [...document.querySelectorAll('[role="button"]')].filter(el => el.getAttribute('aria-label')?.startsWith('Mystery dog'));
      const faces = mysteryCards.map(card => card.children[0]);
      assert.equal(faces.length, 3);
      faces.forEach(face => assert(face, 'Single animation node exists before reveal'));
      await render(round, 'reveal', slot);
      assert.equal(document.querySelectorAll('img').length, reduced ? 3 : 0);
      const pacing = hook.getDiscoveryPacing(round, reduced);
      if (!reduced) {
        assert(!document.querySelector('[data-reward]'), 'Card flips precede reward');
        await pause(pacing.flipDuration / 2 + 20);
        assert.equal(document.querySelectorAll('img').length, 1, 'Chosen identity appears before either unchosen card');
        await pause(pacing.revealDelay - pacing.flipDuration / 2 + 20);
        await pause(pacing.flipDuration / 2 + 50);
      }
      assert.equal(document.querySelectorAll('img').length, 3, 'All three fronts mount');
      if (!reduced) await pause(pacing.flipDuration / 2 + 250);
      if (!reduced) await pause(160); // Let the reward commit start the selected-card lift.
      const buttons = [...document.querySelectorAll('[role="button"]')].filter(el => el.querySelector('img'));
      assert.equal(buttons.length, 3);
      buttons.forEach((button, index) => {
        assert.equal(button.textContent, index === slot ? `Dog ${['a', 'b', 'c'][slot]}` : '???');
        assert.equal(button.getAttribute('aria-label'), index === slot ? `Dog ${['a', 'b', 'c'][slot]}` : 'Undiscovered dog, locked');
        const front = button.querySelector('img').parentElement;
        assert.equal(front, faces[index], 'Reveal reuses the already attached animation node');
        assert.equal(Number(front.style.opacity), index === slot ? 1 : .72);
        assert(front.style.transform.includes('scaleX(1)'), `Card ${index} must finish fully open: ${front.style.transform}`);
        assert.equal(button.children.length, 1, 'No overlapping back face can conceal the dog');
        assert(button.parentElement.style.transform.includes(`translateY(${index === slot ? -6 : 0}px)`), `Only the selected card lifts: ${button.parentElement.style.transform}`);
      });
      assert.equal(document.querySelectorAll('[data-icon="check-circle"]').length, 1);
      assert.equal(document.querySelectorAll('[data-icon="lock"]').length, 2);
      assert.equal(document.querySelector('[data-reward]').dataset.reward, ['a', 'b', 'c'][slot], 'Only the selected dog appears in the reward');
    }
  }
  const summary = { starterCategory: 'sleuth', firstDiscovery: { breedId: 'a', breedName: 'Dog a', coatId: 'a-coat' }, firstDiscoverySetup: {
    stage: 'summary', discoveredTotal: 10, selections: 'bcdefghij'.split('').map(breedId => ({ breedId, coatId: `${breedId}-coat` })),
  } };
  await React.act(async () => root.render(React.createElement(OpeningDiscoveryScreen, { user: { uid: 'test' }, profile: summary })));
  assert.equal(document.querySelectorAll('img').length, 10, 'Summary shows the starter and every actual discovery');
  for (const id of 'abcdefghij') assert(document.body.textContent.includes(`Dog ${id}`), `Summary retains ${id}`);
  assert.match(document.body.textContent, /discovered your first 10 breeds/);
  assert.doesNotMatch(document.body.textContent, /136/);
  assert.match(document.body.textContent, /Explore DoggyDex/);
  saves.length = 0;
  await enterWildCards('test', { firstDiscoverySetup: { stage: 'wild-intro', round: 6 } }, catalog);
  assert.equal(saves.length, 1, 'Wild interlude advances without a tap');
  assert.deepEqual(JSON.parse(JSON.stringify(saves[0][2])), { type: 'continue', stage: 'wild-intro', round: 6 });
  await enterWildCards('test', summary, catalog);
  assert.equal(saves.length, 1, 'Other stages still require player choice');
  const choose = { firstDiscoverySetup: { stage: 'choose', choices: Object.values(rules.STARTER_POOL).flat().map(breedId => ({ breedId })), selections: [] } };
  await React.act(async () => root.render(React.createElement(OpeningDiscoveryScreen, { user: { uid: 'test' }, profile: choose })));
  assert.equal(document.querySelectorAll('[role="tab"]').length, 3);
  assert.equal(document.querySelectorAll('img').length, 0, 'Choose a personality before showing dogs');
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    await React.act(async () => tab.click());
    assert.equal(document.querySelectorAll('img').length, 4, 'Only one category of four dogs is visible');
  }
  assert.equal(saves.length, 1, 'Browsing categories never grants or saves a dog');
  await render(5, 'reveal', 1);
  await render(6, 'wild-intro', 1);
  assert(document.querySelector('[data-reward]'), 'Keep the last reward visible while entering Wild rounds');
  // Use a fresh screen instance so its selected category restores from the save.
  const starter = 'german_shepherd';
  const starterProfile = { ...choose, firstDiscoverySetup: { ...choose.firstDiscoverySetup, round: 0, selectedBreedId: starter } };
  const renderStarter = key => React.act(async () => root.render(React.createElement(OpeningDiscoveryScreen, { key, user: { uid: 'test' }, profile: starterProfile })));
  await renderStarter('select-preview');
  let resolveSelection, rejectSelection;
  saveHandler = async () => new Promise((resolve, reject) => { resolveSelection = resolve; rejectSelection = reject; });
  saves.length = 0;
  const alternate = [...document.querySelectorAll('[role="button"]')].find(button => {
    const id = button.getAttribute('aria-label'); return id && id !== starter && catalog[id];
  });
  const alternateId = alternate.getAttribute('aria-label');
  await React.act(async () => { alternate.click(); alternate.click(); });
  assert.equal(saves.length, 1, 'Preview still prevents duplicate saves');
  assert.equal(alternate.getAttribute('aria-selected'), 'true', 'Tapped starter highlights before the server responds');
  assert(alternate.querySelector('[data-icon="check"]'));
  assert(!document.body.textContent.includes('Saving selection'), 'Selection saving does not flash a temporary button label');
  assert(![...document.querySelectorAll('[role="button"]')].some(button => button.textContent.includes('Begin Your Journey')), 'Journey button waits until the selection is saved');
  await React.act(async () => resolveSelection({ ...starterProfile, firstDiscoverySetup: { ...starterProfile.firstDiscoverySetup, selectedBreedId: alternateId } }));
  assert.equal(alternate.getAttribute('aria-selected'), 'true', 'Confirmed selection remains while the live profile is stale');
  assert([...document.querySelectorAll('[role="button"]')].some(button => button.textContent.includes('Begin Your Journey')), 'Journey button appears when the selection is ready');
  await React.act(async () => alternate.click());
  assert.equal(saves.length, 1, 'Retapping the selected starter does not save again');
  const original = document.querySelector('[aria-label="german_shepherd"]');
  await React.act(async () => original.click());
  assert.equal(original.getAttribute('aria-selected'), 'true');
  await React.act(async () => rejectSelection(Error('offline')));
  assert.equal(original.getAttribute('aria-selected'), 'false', 'Failed preview rolls back');
  assert.equal(alternate.getAttribute('aria-selected'), 'true', 'Last confirmed choice survives failure');
  assert(document.body.textContent.includes('offline'));
  saveHandler = async () => ({});
  await renderStarter('confirm-success');
  assert(preloads.includes(`${starter}.jpg`), 'Reveal image is decoded before confirmation');
  let resolveSave;
  saveHandler = async () => new Promise(resolve => { resolveSave = resolve; });
  saves.length = 0;
  const confirm = [...document.querySelectorAll('[role="button"]')].find(button => button.textContent === 'Begin Your Journey \u2192');
  const normalColor = window.getComputedStyle(confirm).backgroundColor;
  await React.act(async () => { confirm.click(); confirm.click(); });
  assert.equal(saves.length, 1, 'Rapid confirmation taps submit once');
  assert.match(confirm.textContent, /Preparing your First Discovery…/);
  assert.equal(confirm.getAttribute('aria-busy'), 'true');
  assert.equal(confirm.getAttribute('aria-disabled'), 'true');
  assert.equal(window.getComputedStyle(confirm).opacity, '1', 'Loading stays full contrast');
  assert.equal(window.getComputedStyle(confirm).backgroundColor, normalColor);
  const selectedCard = document.querySelector(`[aria-label="${starter}"]`);
  assert.equal(selectedCard.getAttribute('aria-selected'), 'true');
  assert(selectedCard.querySelector('[data-icon="check"]'), 'The selected dog keeps its check during saving');
  assert(!document.querySelector('[data-reward]'), 'Do not reveal before the transaction commits');
  const committed = { ...starterProfile, starterCategory: 'sleuth', firstDiscovery: { breedId: starter, coatId: `${starter}-coat` }, firstDiscoverySetup: { ...starterProfile.firstDiscoverySetup, stage: 'first-reveal' } };
  await React.act(async () => resolveSave(committed));
  assert.equal(document.querySelector('[data-reward]').dataset.reward, starter, 'Committed result reveals immediately while the profile prop is still stale');
  assert.equal(document.querySelector('[data-reward]').dataset.image, `decoded-${starter}.jpg`, 'The reveal reuses the decoded image');

  saveHandler = async () => ({});
  await renderStarter('confirm-failure');
  let rejectSave;
  saveHandler = async () => new Promise((_resolve, reject) => { rejectSave = reject; });
  const retryConfirm = [...document.querySelectorAll('[role="button"]')].find(button => button.textContent === 'Begin Your Journey \u2192');
  await React.act(async () => retryConfirm.click());
  await React.act(async () => rejectSave(Error('offline')));
  assert(!document.querySelector('[data-reward]'), 'Failed commits never grant a local reveal');
  assert.notEqual(retryConfirm.getAttribute('aria-disabled'), 'true');
  assert.equal(retryConfirm.textContent, 'Begin Your Journey \u2192', 'A failed confirmation can be retried');
  saveHandler = async () => ({});
  await renderStarter('late-navigation');
  saveHandler = async () => new Promise(resolve => { resolveSave = resolve; });
  const lateConfirm = [...document.querySelectorAll('[role="button"]')].find(button => button.textContent.startsWith('Begin Your Journey'));
  await React.act(async () => lateConfirm.click());
  await React.act(async () => root.unmount());
  await React.act(async () => resolveSave({ firstDiscoverySetup: { stage: 'complete' } }));
  assert.equal(navigation.length, 0, 'A late save cannot navigate after leaving onboarding');
  dom.window.close();
  console.log('Mounted discovery screen: all nine rounds, reveals, reduced motion, immediate confirmation loading, duplicate prevention, image preload, committed handoff and failed-save retry passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; root.unmount(); dom.window.close(); });
