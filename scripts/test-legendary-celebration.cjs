const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const { createLegendaryCelebrationQueue } = require('../lib/legendary-celebration-queue');
const config = require('../data/trainer-paths-v3.json');
const catalog = require('../data/dog-breeds.json');
const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost' });
global.window = dom.window; global.document = dom.window.document; global.ShadowRoot = dom.window.ShadowRoot;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const rn = require('react-native-web');
let reduced = false, finishAnimation, continued = 0;
const sounds = [], timings = [], timers = new Map();
let timerId = 0;
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/legendary-discovery-celebration.jsx', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
const graphic = ({ children }) => React.createElement('span', null, children);
const context = vm.createContext({
  React, ...React, ...rn, BreedPhonetic: () => null, ThemedText: rn.Text,
  useWindowDimensions: () => ({ width: 320, height: 568 }),
  useSafeAreaInsets: () => ({ top: 20, bottom: 16 }), useReducedMotion: () => reduced,
  TRAINER_CLASS_PRESENTATION: { all: { name: 'Companion, Sleuth & Adventurer', accent: 'gold' }, companion: { name: 'Companion', accent: 'pink' }, sleuth: { name: 'Sleuth', accent: 'purple' }, adventurer: { name: 'Adventurer', accent: 'green' } },
  Image: ({ source }) => React.createElement('img', { src: source }),
  MaterialCommunityIcons: ({ name }) => React.createElement('span', { 'data-icon': name }),
  Svg: graphic, Defs: graphic, RadialGradient: graphic, Stop: graphic, Circle: graphic,
  CelebrationConfetti: () => React.createElement('span', { 'data-particles': true }),
  AccessibilityInfo: { announceForAccessibility() {} },
  playSoundEffect: id => sounds.push(id), triggerHaptic() {}, SFX: { LEGENDARY_UNLOCK: 'legendary-chime' }, HAPTIC: { SUCCESS: 'success' },
  setTimeout: (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId; }, clearTimeout: id => timers.delete(id),
  Animated: { ...rn.Animated, timing: (value, options) => {
    timings.push(options);
    return { start(cb) { finishAnimation = () => { value.setValue(1); cb({ finished: true }); }; }, stop() {} };
  } },
});
vm.runInContext(code, context);
const Component = vm.runInContext('LegendaryDiscoveryCelebration', context);
const root = createRoot(document.getElementById('root'));
const continueButton = () => [...document.querySelectorAll('[role="button"]')].find(el => el.textContent === 'Continue');
const click = element => React.act(async () => element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
async function main() {
  // Exercise the real callable wrapper: notify only after commit, and do not
  // lose a committed reward if the separate profile read subsequently fails.
  let committed = false, duplicate = false, failSave = false, notified = 0;
  const storeCode = require('@babel/core').transformSync(fs.readFileSync('lib/trainer-path-store.js', 'utf8'), {
    configFile: false, babelrc: false, plugins: [() => ({ visitor: {
      ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
    } })],
  }).code;
  const storeContext = vm.createContext({
    setTimeout, clearTimeout,
    auth: { currentUser: { uid: 'user' } }, functions: {}, db: {}, doc: () => ({}),
    httpsCallable: () => async () => { if (failSave) throw Error('save failed'); committed = true; return { data: { duplicate, legendaryBreedIds: ['azawakh'] } }; },
    getDocFromServer: async () => { throw Error('refresh failed'); },
  });
  vm.runInContext(storeCode, storeContext);
  const notify = () => { assert(committed); notified++; };
  await assert.rejects(storeContext.advanceTrainerPath('user', { type: 'sync' }, notify), /refresh failed/);
  assert.equal(notified, 1);
  duplicate = true;
  await assert.rejects(storeContext.advanceTrainerPath('user', { type: 'sync' }, notify), /refresh failed/);
  assert.equal(notified, 1, 'Replayed grants do not notify');
  failSave = true; committed = false;
  await assert.rejects(storeContext.advanceTrainerPath('user', { type: 'sync' }, notify), /save failed/);
  assert.equal(notified, 1, 'Failed grants do not notify');
  let pending = [];
  const queue = createLegendaryCelebrationQueue(events => { pending = events; });
  const ids = config.legendaryTier.slots.map(s => s.breedId);
  const first = queue.enqueue('user', [...ids, ids[0], 'beagle'], config.legendaryTier.slots);
  const retry = queue.enqueue('user', ids, config.legendaryTier.slots);
  assert.equal(pending.length, 5);
  queue.complete('wrong-user', ids[0]); assert.equal(pending.length, 5);
  ids.forEach(id => queue.complete('user', id));
  assert.equal(await first, true); assert.equal(await retry, true);
  await queue.enqueue('user', ids, config.legendaryTier.slots); assert.equal(pending.length, 0);
  const cancelled = queue.enqueue('other-user', ids, config.legendaryTier.slots);
  queue.reset(null); assert.equal(await cancelled, false);
  for (const motion of [false, true]) for (const slot of config.legendaryTier.slots) {
    reduced = motion;
    const breed = config.breeds[slot.breedId];
    const coat = catalog.breeds.find(b => b.breed_id === slot.breedId).coats.find(c => c.coat_id === breed.defaultCoatId);
    // Pending shared legends have no artwork yet; exercise their presentation with a fixture URL.
    if (coat.image_exists !== false) assert(fs.existsSync(`img/${coat.img_filename}`));
    const previousSounds = sounds.length, previousContinues = continued;
    await React.act(async () => root.render(React.createElement(Component, { key: `${motion}-${slot.breedId}`, breed, trainerClass: slot.class, imageSource: coat.img_filename, onContinue: () => continued++ })));
    assert(document.body.textContent.includes('LEGENDARY DISCOVERY'));
    assert(document.body.textContent.includes(breed.name));
    assert.equal(document.querySelector('img').getAttribute('src'), coat.img_filename);
    if (!motion) {
      assert.equal(continueButton().getAttribute('aria-disabled'), 'true');
      assert.equal(timings.at(-1).duration, 2000);
      assert.equal(timings.at(-1).useNativeDriver, true);
      if (slot.class === 'adventurer') await React.act(async () => finishAnimation());
      else {
        if (slot.class === 'sleuth') await React.act(async () => [...timers.values()].find(t => t.delay === 1300).fn());
        await click(document.querySelector('[aria-label="Skip reveal animation"]'));
      }
      assert.equal(continued, previousContinues, 'Skipping does not dismiss');
    }
    assert.notEqual(continueButton().getAttribute('aria-disabled'), 'true');
    assert.equal(sounds.length, previousSounds + 1, 'Exactly one sound per reveal');
    assert.equal(timers.size, 0, 'Settling cancels remaining particles and sound timers');
    await click(continueButton()); assert.equal(continued, previousContinues + 1);
  }
  await React.act(async () => root.unmount());
  dom.window.close();
  console.log('PASS: five Legendary presentations/classes, skip versus dismiss, timed reveal, reduced motion, sound once, queued deduplication and account cancellation.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
