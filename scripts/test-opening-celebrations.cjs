const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');

const { code } = babel.transformSync(fs.readFileSync('components/first-discovery-celebration.jsx', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); },
    ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
function render(props, reduced = false) {
  const timings = [], sounds = [], haptics = [], timers = new Map(), cleanups = [];
  let nextId = 0, stopped = false;
  class Value { interpolate() { return 1; } }
  const context = vm.createContext({
    React: { createElement: (type, props, ...children) => ({ type, props, children }) },
    useRef: value => ({ current: value }), useState: () => [reduced, () => {}],
    useEffect: fn => cleanups.push(fn()),
    AccessibilityInfo: { isReduceMotionEnabled: () => ({ catch: () => ({ then: fn => fn(reduced) }) }) },
    Animated: { Value, View: 'AnimatedView', timing: (_value, options) => {
      timings.push(options); return { start() {}, stop() { stopped = true; } };
    } },
    Easing: { out: value => value, back: () => 'back', cubic: 'cubic' },
    setTimeout: (fn, delay) => { timers.set(++nextId, { fn, delay }); return nextId; },
    clearTimeout: id => timers.delete(id),
    playSoundEffect: sound => sounds.push(sound), triggerHaptic: haptic => haptics.push(haptic),
    SFX: { DISCOVERY: 'discovery', TIER_UNLOCK: 'rare', DOGGYDEX_COMPLETE: 'ultra' },
    HAPTIC: { LIGHT: 'light', SUCCESS: 'success', MEDIUM: 'medium', HEAVY: 'heavy' },
    View: 'View', BreedPhonetic: () => null, ThemedText: 'Text', Image: 'Image', MaterialIcons: 'Icon', CelebrationConfetti: 'Confetti',
    StyleSheet: { create: value => value }, DoggyDexTheme: { colors: {}, shadow: {} },
    getLocalImgAsset: filename => filename,
  });
  vm.runInContext(code, context);
  const tree = context.FirstDiscoveryCelebration({
    breed: { name: 'Example dog', coats: [{ id: 'coat', filename: 'dog.jpg', name: 'White & Black' }] },
    coatId: 'coat', ...props,
  });
  const contains = (node, type) => node && typeof node === 'object' &&
    (node.type === type || (node.children || []).some(child => contains(child, type)));
  const feedback = [...timers.values()].find(timer => timer.delay === 0);
  assert(feedback, 'Feedback starts with the reveal, with no pre-reveal pause');
  feedback.fn();
  assert.equal(timings.length, 1);
  assert.equal(timings[0].delay || 0, 0);
  const result = { duration: timings[0].duration, confetti: !!contains(tree, 'Confetti'), sound: sounds[0], haptic: haptics[0] };
  cleanups.forEach(cleanup => cleanup?.());
  assert.equal(timers.size, 0, 'Leaving a reveal cancels feedback timers');
  assert(stopped, 'Leaving stops the animation');
  return result;
}
assert.deepEqual(render({ first: true, firstDog: true }), { duration: 600, confetti: true, sound: 'discovery', haptic: 'success' });
assert.deepEqual(render({ quick: true, rarity: 'common' }), { duration: 240, confetti: false, sound: 'discovery', haptic: 'light' });
assert.deepEqual(render({ quick: true, rarity: 'rare' }), { duration: 800, confetti: true, sound: 'rare', haptic: 'success' });
assert.deepEqual(render({ quick: true, rarity: 'common', expedition: true }), { duration: 800, confetti: true, sound: 'rare', haptic: 'success' });
assert.deepEqual(render({ quick: true, rarity: 'ultra-rare' }), { duration: 1000, confetti: true, sound: 'ultra', haptic: 'heavy' });
for (const props of [{ firstDog: true }, { quick: true }, { rarity: 'rare' }, { expedition: true }]) {
  assert.equal(render(props, true).duration, 0, 'Reduced motion skips reveal motion');
}
console.log('Opening celebration hierarchy passed: First Dog, quick, rare, Expedition, Ultra Rare, immediate feedback, reduced motion and cleanup.');
