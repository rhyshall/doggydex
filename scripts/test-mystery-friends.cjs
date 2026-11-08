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
const sounds = [];
const common = {
  playSoundEffect: name => sounds.push(name), triggerHaptic: () => {}, SFX: { DISCOVERY: 'discovery' }, HAPTIC: { SUCCESS: 'success' },
  React, ...React, ...rn, setTimeout, clearTimeout,
  BreedPhonetic: () => null, ThemedText: rn.Text, MaterialIcons: ({ name }) => React.createElement('span', { 'data-icon': name }),
  Image: Object.assign(({ source, style, contentFit }) => React.createElement('img', { src: source, style: rn.StyleSheet.flatten(style), 'data-fit': contentFit }), { loadAsync: async source => { preloads.push(source); return `decoded-${source}`; } }),
  getLocalImgAsset: file => file, useReducedMotion: () => reduced,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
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
const cards = load('components/discovery-cards.jsx', {}, 'DiscoveryCards');
const grid = load('components/trainer-card-grid.jsx', cards, 'TrainerCardGrid');
const theme = { colors: { primary: '#FF6A00', gold: '#FFA51F', card: '#FFF6E8', border: '#E7CDA8', text: '#2F251F', error: '#E84B4B' } };
const { MysteryFriends } = load('components/mystery-friends.jsx', { ...grid, discoveryPresentation: require('../lib/discovery-rarity').discoveryPresentation, DoggyDexTheme: theme,
  ...load('components/discovery-completion.jsx', { DoggyDexTheme: theme }, 'DiscoveryCompletion'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
  Modal: ({ visible, children }) => visible ? React.createElement('section', { 'data-celebration': true }, children) : null,
}, 'MysteryFriends');
const root = createRoot(document.getElementById('root'));
const pause = ms => React.act(() => new Promise(resolve => setTimeout(resolve, ms)));
const ids = 'abcdefg'.split('');
let picks = [], continues = 0;
async function render(selectedIds, revealId, key = 'tier1', pool = ids, allChoices = false, roundComplete = false, extra = {}) {
  await React.act(async () => root.render(React.createElement(MysteryFriends, { key, allChoices, roundComplete, ids: pool, catalog, selectedIds, revealId, trainerClass: 'sleuth', busy: false, ...extra,
    onChoose: slot => picks.push(slot), onContinue: () => continues++,
  })));
}
async function run() {
  for (const motion of [false, true]) {
    reduced = motion;
    await render([], null, String(motion));
    assert.equal(document.querySelectorAll('img').length, 0, 'Unchosen photos stay hidden');
    const backs = [...document.querySelectorAll('[aria-label^="Mystery dog"]')];
    assert.equal(backs.length, 7);
    const rows = backs.map(el => el.parentElement.parentElement);
    assert.equal(rows.filter(row => row === rows[0]).length, 3, 'First row has three cards');
    assert.equal(rows.filter(row => row === rows[3]).length, 3, 'Second row has three cards');
    assert(!document.body.textContent.includes('DOGGYDEX'), 'Card backs omit tiny branding');
    assert.equal(rows.filter(row => row === rows[6]).length, 1, 'Last row preserves the three-column card width');
    const original = backs[2];
    await render(['c'], 'c', String(motion));
    if (!motion) { assert(!document.querySelector('[data-celebration]')); await pause(850); }
    assert(document.querySelector('[data-celebration]'), 'Celebration follows flip');
    assert.equal(sounds.at(-1), 'discovery', 'Discovery popup plays its sound');
    const soundCount = sounds.length;
    await render(['c'], 'c', String(motion));
    assert.equal(sounds.length, soundCount, 'Rerenders do not repeat discovery audio');
    assert.equal(document.querySelector('[aria-label="Dog c"]'), original, 'Chosen card keeps its node and slot');
    assert.equal(document.querySelectorAll('[aria-label^="Mystery dog"][aria-disabled="true"]').length, 6, 'Selection locked during celebration');
    assert.equal(document.querySelectorAll('img').length, 2, 'Only chosen identity appears in grid and celebration');
    await React.act(async () => [...document.querySelectorAll('[role="button"]')].find(el => el.textContent === 'Continue').click());
    await render(['c'], null, String(motion));
    assert(!document.querySelector('[data-celebration]'));
    assert.equal(document.querySelectorAll('img').length, 1, 'Chosen card stays face-up');
    assert.equal(document.querySelectorAll('[aria-label^="Mystery dog"]:not([aria-disabled="true"])').length, 6);
  }
  reduced = true;
  await render([], null, 'pending-pick', ids, true, false, { pendingRevealId: 'b', busy: true });
  assert.equal(document.querySelectorAll('img').length, 1, 'Later wildcard flips while save is still pending');
  assert(!document.querySelector('[data-celebration]'), 'Progression waits for confirmation');
  await render([], null, 'pending-pick', ids, true, false, { pendingRevealId: 'b', error: 'Retry save' });
  assert.equal(document.querySelectorAll('img').length, 1, 'Failed save preserves the chosen card for retry');
  assert.equal(document.querySelectorAll('[aria-label^="Mystery dog"]:not([aria-disabled="true"])').length, 0, 'Pending pick locks other cards');
  await render(['b'], 'b', 'pending-pick', ids, true, false, { pendingRevealId: 'b' });
  assert(document.querySelector('[data-celebration]'), 'Confirmation celebrates the already flipped card');
  await render(['j'], 'j', 'resume', 'abcdefghij'.split(''));
  assert(document.querySelector('[data-celebration]'), 'Reload resumes a reveal on later pages');
  assert.equal(continues, 2);
  await render(['a', 'b', 'c'], 'c', 'round-complete', ids, false, true);
  assert(document.querySelector('[data-celebration]').textContent.includes(catalog.c.name), 'Third pick gets its own breed reveal');
  assert(!document.body.textContent.includes('3 New Breeds Discovered!'), 'Trio waits for the final individual reveal');
  await pause(700);
  assert(document.querySelector('[data-celebration]'), 'Third reveal remains visible briefly');
  await pause(850);
  assert(!document.querySelector('[data-celebration]'), 'Round completion stays beneath the cards');
  assert.equal(document.body.textContent.split('3 New Breeds Discovered!').length - 1, 1);
  const continueButton = [...document.querySelectorAll('[role="button"]')].find(el => el.textContent === 'Continue');
  assert(continueButton && continueButton.getAttribute('aria-disabled') !== 'true', 'Continue is immediately available');
  assert.equal(window.getComputedStyle(continueButton).backgroundColor, 'rgb(255, 106, 0)', 'Continue uses DoggyDex orange');
  assert.equal(document.querySelectorAll('[aria-label^="Mystery dog"]').length, 0, 'Completion replaces mystery cards with selected breeds only');
  assert.equal(document.querySelectorAll('img').length, 3, 'Completion shows exactly three selected photos');
  for (const id of ['a', 'b', 'c']) assert(document.body.textContent.includes(catalog[id].name));
  assert.equal(continues, 2, 'Round completion waits for Continue');
  for (const [rarity, heading] of [[undefined, 'New Friend Discovered!'], ['rare', 'Rare Discovery!'], ['ultra-rare', 'Ultra-Rare Discovery!']]) {
    catalog.a.rarity = rarity;
    await render(['a'], 'a', 'rarity-' + rarity);
    assert(document.querySelector('[data-celebration]').textContent.includes(heading));
    assert.equal(document.querySelectorAll('[data-celebration]').length, 1);
  }
  const wildcardIds = Object.values(rules.STARTER_POOL).flat().slice(0, 11);
  await render([], null, 'all-wildcards', wildcardIds, true);
  assert.equal(document.querySelectorAll('[aria-label^="Mystery dog"]').length, 11, 'All eleven Wildcard choices are mounted together');
  assert(!document.body.textContent.includes('Page '), 'Wildcard choices have no pagination');
  const last = [...document.querySelectorAll('[aria-label^="Mystery dog"]')].at(-1);
  await React.act(async () => last.click());
  assert.equal(picks.at(-1), 10, 'Last visible card preserves its original slot');
  await render([wildcardIds[10]], wildcardIds[10], 'all-wildcards', wildcardIds, true);
  assert(document.querySelector('[data-celebration]'), 'Last Wildcard still flips and reveals');
  const data = require('../data/dog-breeds.json').breeds;
  const assetMap = fs.readFileSync('lib/local-image-assets.js', 'utf8');
  const realBreeds = ['rhodesian_ridgeback', 'canadian_eskimo'].map(id => {
    const breed = data.find(b => b.breed_id === id);
    const coat = breed.coats.find(c => c.coat_id === breed.default_unlock_coat);
    assert(coat, 'Default coat exists');
    assert(fs.existsSync('img/' + coat.img_filename), 'Default photograph exists');
    assert(assetMap.includes("'" + coat.img_filename + "': require("), 'Photograph is registered with existing resolver');
    return { id, name: breed.breed_name || breed.breed, coats: [{ filename: coat.img_filename }] };
  });
  for (const cardHeight of [100, 145]) {
    await React.act(async () => root.render(React.createElement(cards.DiscoveryCards, {
      key: 'square-' + cardHeight, breeds: realBreeds, compact: true, squarePhoto: true, cardHeight,
      selectedSlots: [0, 1], revealedSlots: [0, 1], onChoose: () => {},
    })));
    const photos = [...document.querySelectorAll('img')];
    assert.equal(photos.length, 2);
    photos.forEach((photo, index) => {
      const size = parseFloat(photo.style.width);
      assert(size > 0);
      assert.equal(photo.style.height, photo.style.width, 'Image has explicit square dimensions');
      assert.equal(photo.parentElement.style.width, photo.style.width);
      assert.equal(photo.parentElement.style.height, photo.style.height);
      assert(size + 28 + 13 <= cardHeight, 'Photo plus label fit inside card');
      assert.equal(photo.dataset.fit, 'cover');
      assert(photo.src.endsWith(realBreeds[index].coats[0].filename));
      assert(photo.parentElement.parentElement.textContent.includes(realBreeds[index].name));
    });
  }
  reduced = false;
  await React.act(async () => root.render(React.createElement(cards.DiscoveryCards, {
    key: 'android-photo-mount', breeds: realBreeds, compact: true, squarePhoto: true, cardHeight: 120,
    selectedSlots: [0], revealedSlots: [0], onChoose: () => {},
  })));
  const mountedPhoto = document.querySelector('img');
  assert(mountedPhoto, 'Selected photo mounts before the flip midpoint');
  assert.equal(document.querySelectorAll('img').length, 1, 'Unselected dog stays hidden');
  await pause(850);
  assert.equal(document.querySelector('img'), mountedPhoto, 'Flip reveals the same mounted image rather than inserting an image into a flattened view');
  await React.act(async () => root.unmount());
  console.log('PASS: three-column grid, stable card positions, hidden identities, flip-before-celebration, selection lock, persistent fronts, reduced motion, paginated resume.');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
