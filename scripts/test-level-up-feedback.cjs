/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');

const files = ['lib/level-up-feedback.js', 'hooks/use-level-up-feedback.js', 'components/trainer-level-up-toast.jsx'];
const code = files.map(file => babel.transformSync(fs.readFileSync(require('node:path').join(__dirname, '..', file), 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [() => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } }), ['@babel/plugin-transform-react-jsx', { runtime: 'classic' }]],
}).code).join('\n');
let slots = [], cursor = 0, pendingEffects = [], dirty = false;
const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const sounds = [], haptics = [], sequences = [];
class Value { constructor(value) { this.value = value; } interpolate() { return 1; } }
const context = vm.createContext({
  React: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) },
  useState(initial) {
    const index = cursor++;
    if (!slots[index]) slots[index] = { value: initial };
    return [slots[index].value, next => {
      const value = typeof next === 'function' ? next(slots[index].value) : next;
      if (!Object.is(value, slots[index].value)) { slots[index].value = value; dirty = true; }
    }];
  },
  useRef(current) { const index = cursor++; return slots[index] || (slots[index] = { current }); },
  useCallback(fn, deps) {
    const index = cursor++;
    if (!same(slots[index]?.deps, deps)) slots[index] = { fn, deps };
    return slots[index].fn;
  },
  useEffect(fn, deps) {
    const index = cursor++;
    if (!same(slots[index]?.deps, deps)) pendingEffects.push(() => {
      slots[index]?.cleanup?.();
      slots[index] = { deps, cleanup: fn() };
    });
  },
  Animated: {
    Value, View: 'AnimatedView', timing: (_, options) => options, delay: duration => ({ duration }),
    sequence(steps) {
      const sequence = { steps, start(done) { this.done = done; }, stop() { this.stopped = true; } };
      sequences.push(sequence); return sequence;
    },
  },
  Easing: { out: v => v, cubic: 'cubic' }, StyleSheet: { create: v => v },
  DoggyDexTheme: { colors: {}, shadow: {} }, View: 'View', MaterialIcons: 'Icon', ThemedText: 'Text',
  useSafeAreaInsets: () => ({ top: 48, bottom: 24, left: 0, right: 0 }),
  SFX: { LEVEL_UP: 'levelUp' }, HAPTIC: { SUCCESS: 'success' },
  playSoundEffect: name => sounds.push(name), triggerHaptic: name => haptics.push(name),
});
vm.runInContext(code, context);
const reward = (previousLevel, level, extra = {}) => ({ previousLevel, level, didLevelUp: level > previousLevel, ...extra });
const levels = data => Array.from(context.getLevelUpFeedbackLevels(data));
assert.deepEqual(levels(reward(2, 3)), [3]);
assert.deepEqual(levels(reward(2, 5)), [3, 4, 5]);
for (const extra of [{ duplicate: true }, { didLevelUp: false }]) {
  assert.deepEqual(levels(reward(2, 3, extra)), []);
}
assert.deepEqual(levels(reward(2, 3, { rankUps: [{}], tierUnlocks: [{}] })), [3]);
assert.deepEqual(levels(reward(3, 3)), []);
assert.deepEqual(levels(reward(undefined, 3)), []);
function render(fn) {
  let result, attempts = 0;
  do {
    dirty = false; cursor = 0;
    result = fn();
    const effects = pendingEffects; pendingEffects = []; effects.forEach(effect => effect());
    assert(++attempts < 20, 'Hooks must settle');
  } while (dirty);
  return result;
}
let active = true, blocked = false, uid = 'player';
const hook = () => render(() => context.useLevelUpFeedback(active, blocked, uid));
let feedback = hook();
feedback.show(reward(2, 4)); feedback = hook(); assert.equal(feedback.level, 3);
feedback.show(reward(2, 4)); feedback.dismiss(); feedback = hook(); assert.equal(feedback.level, 4);
feedback.dismiss(); feedback = hook(); assert.equal(feedback.level, undefined, 'No duplicate queued levels');
feedback.show(reward(4, 5)); feedback = hook(); assert.equal(feedback.level, 5);
blocked = true; feedback = hook(); assert.equal(feedback.level, null);
blocked = false; feedback = hook(); assert.equal(feedback.level, 5, 'A temporary modal preserves queued feedback');
feedback.dismiss(); feedback = hook();
feedback.show(reward(5, 6)); hook(); active = false; feedback = hook();
feedback.show(reward(6, 7)); active = true; feedback = hook(); assert.equal(feedback.level, undefined, 'No stale toast after leaving/results');
feedback.show(reward(6, 7)); hook(); uid = 'other-player'; feedback = hook(); assert.equal(feedback.level, undefined);
feedback.show(reward(2, 3)); feedback = hook(); feedback.clear(); feedback = hook(); assert.equal(feedback.level, undefined);

for (const reduceMotion of [false, true]) {
  slots = []; pendingEffects = []; sounds.length = 0; haptics.length = 0; sequences.length = 0;
  let dismissed = 0;
  const toast = render(() => context.TrainerLevelUpToast({ level: 8, reduceMotion, onDismiss: () => { dismissed++; } }));
  assert.equal(toast.props.pointerEvents, 'none', 'Toast must not intercept answers');
  assert.equal(toast.props.style.bottom, 37, 'Bubble stays beside the mascot in the quiz header');
  assert.deepEqual(sounds, ['levelUp']); assert.deepEqual(haptics, ['success']);
  assert.equal(sequences[0].steps.reduce((ms, step) => ms + step.duration, 0), 2500);
  assert.equal(dismissed, 0);
  sequences[0].done({ finished: true }); assert.equal(dismissed, 1);
  slots.forEach(slot => slot?.cleanup?.()); assert.equal(sequences[0].stopped, true);
}
console.log('Level-up range/priority, queued levels, duplicate protection, dismissal, lifecycle/reset, paired sound/haptic, reduced motion, and non-interactive 2.5s speech bubble passed.');
