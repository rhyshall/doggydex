const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const rules = require('../lib/guided-quiz-rules');
const { getStreakBonusXP } = require('../lib/progression-rules');

const { code } = babel.transformSync((fs.readFileSync('components/streak-reward-content.jsx', 'utf8').replace(/\bstyles\b/g, 'streakStyles') + '\n' + fs.readFileSync('components/tutorial-concept-demo.jsx', 'utf8')).replace(/^import .*$/gm, ''), {
  configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })],
});
function harness(kind, reduced = false, streakValue = 4) {
  const haptics = [], animations = [], pendingAnimations = new Map();
  let cursor = 0, nextId = 0, dirty = false, effects = [];
  const state = [], timers = new Map();
  class Value { constructor(value) { this.value = value; } setValue(value) { this.value = value; } interpolate() { return this.value; } }
  const animation = (value, options) => { let id; return {
    start(done) { animations.push(options); id = ++nextId; pendingAnimations.set(id, () => { value.setValue(options.toValue); done?.({ finished: true }); }); },
    stop() { pendingAnimations.delete(id); },
  }; };
  const context = vm.createContext({
    ...rules, getStreakBonusXP, XP_REWARDS: { CORRECT_ANSWER: 10 },
    unlockLevels: require('../data/breed-unlock-levels.json'),
    DoggyDexTheme: { colors: {} }, quizStyles: {}, playTouchSound() {},
    HAPTIC: { LIGHT: 'light' }, triggerHaptic: type => haptics.push(type),
    Animated: { Value, View: 'AnimatedView', timing: animation, spring: animation },
    AccessibilityInfo: { isReduceMotionEnabled: () => ({ then(fn) { fn(reduced); return { catch() {} }; } }), addEventListener: () => ({ remove() {} }) },
    useRef(initial) { const i = cursor++; if (!(i in state)) state[i] = { current: initial }; return state[i]; },
    React: { createElement: (type, props, ...children) => typeof type === 'function' ? type(props || {}) : ({ type, props: props || {}, children }) },
    View: 'View', ThemedText: 'Text', Pressable: 'Pressable', MaterialIcons: 'Icon',
    StyleSheet: { create: styles => styles },
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], value => { const next = typeof value === 'function' ? value(state[index]) : value; if (next !== state[index]) { state[index] = next; dirty = true; } }];
    },
    useEffect(fn, deps) {
      const i = cursor++, old = state[i];
      if (!old || deps.some((v, n) => v !== old.deps[n])) effects.push(() => { old?.cleanup?.(); state[i] = { deps, cleanup: fn() }; });
    },
    setTimeout(fn) { timers.set(++nextId, fn); return nextId; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(code, context);
  const flatten = tree => !tree ? '' : Array.isArray(tree) ? tree.map(flatten).join(' ') : typeof tree === 'object' ? flatten(tree.children) : String(tree);
  const find = (tree, label) => {
    if (!tree || typeof tree !== 'object') return null;
    if (tree.type === 'Pressable' && flatten(tree).includes(label)) return tree;
    for (const child of (Array.isArray(tree) ? tree : tree.children || [])) {
      const found = find(child, label); if (found) return found;
    }
    return null;
  };
  let tree;
  function render() {
    let passes = 0;
    do {
      assert(++passes < 20, 'Render loop'); dirty = false; cursor = 0; effects = [];
      tree = kind === 'badge' ? context.StreakBadge({ streak: streakValue }) : kind === 'xp' ? context.XpTutorialExample() : kind === 'coats' ? context.CoatTutorialExample() : context.TutorialConceptDemo({ kind });
      effects.forEach(fn => fn());
    } while (dirty);
  }
  render();
  return {
    haptics, animations,
    text: () => flatten(tree),
    press(label) { const button = find(tree, label); assert.ok(button, label); button.props.onPress(); render(); },
    finishAnimation() { const [id, fn] = pendingAnimations.entries().next().value || []; assert(fn, 'An animation should be pending'); pendingAnimations.delete(id); fn(); render(); },
    tick() { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); render(); },
    unmount() { state.forEach(value => value?.cleanup?.()); }, pending: () => timers.size + pendingAnimations.size,
  };
}

const lives = harness('lives');
lives.press('Try a wrong answer'); assert.match(lives.text(), /one heart lost, streak reset/);
lives.press('Reset'); assert.match(lives.text(), /three lives/);
const timer = harness('timer');
timer.press('Start'); timer.tick(); timer.tick(); timer.tick();
assert.match(timer.text(), /Time’s up: one heart lost/);
assert.equal(timer.pending(), 0);
timer.press('Replay'); assert.equal(timer.pending(), 1);
timer.unmount(); assert.equal(timer.pending(), 0, 'Leaving a lesson cancels its countdown');
for (const reduced of [false, true]) {
  const coats = harness('coats', reduced);
  assert.match(coats.text(), /1\s+\/ 3/);
  assert.doesNotMatch(coats.text(), /Example breed with|Real breeds|Recognizing a coat/);
  coats.press('Collect'); assert.match(coats.text(), /2\s+\/ 3/);
  if (!reduced) {
    coats.press('Collect'); assert.match(coats.text(), /2\s+\/ 3/, 'Repeated tap while stamping does not collect another coat');
    coats.finishAnimation();
  }
  assert.equal(coats.haptics.length, 1);
  coats.press('Collect'); assert.match(coats.text(), /3\s+\/ 3/);
  if (!reduced) { coats.finishAnimation(); assert.match(coats.text(), /Breed Complete!/); coats.finishAnimation(); }
  assert.match(coats.text(), /Breed Complete!/);
  assert.match(coats.text(), /Reset example/);
  assert.equal(coats.haptics.length, 2);
  coats.tick(); assert.equal(coats.haptics.length, 2);
  coats.press('Reset'); assert.match(coats.text(), /1\s+\/ 3/);
  assert.doesNotMatch(coats.text(), /Breed Complete!/);
  coats.press('Collect'); coats.unmount(); assert.equal(coats.pending(), 0);
}
assert.equal(rules.getGuidedResultMessage(2).title, 'Collect every coat');
assert.equal(rules.getGuidedResultMessage(2).body, 'Collect every coat to earn this breed’s trophy.');
for (const reduced of [false, true]) {
  const xp = harness('xp', reduced);
  assert.match(xp.text(), /\+\s*10\s+XP/);
  assert.match(xp.text(), /Level\s+3\s+\u2192 Level\s+4/);
  assert.match(xp.text(), /Earn XP to reach the next level/);
  assert.doesNotMatch(xp.text(), /Tier 2|Trainer titles/);
  xp.press('See a tier unlock');
  if (!reduced) {
    assert.doesNotMatch(xp.text(), /Tier 2|Reset example/);
    assert.equal(xp.haptics.length, 0);
    xp.finishAnimation(); // Bar fills before the level changes.
    assert.match(xp.text(), /Level\s+4/);
    assert.doesNotMatch(xp.text(), /\+\s*10|Tier 2/);
    xp.finishAnimation(); // Lock opens before the tier message pops.
    assert.match(xp.text(), /Tier 2 unlocked!/);
    assert.doesNotMatch(xp.text(), /Reset example/);
    xp.finishAnimation();
  }
  assert.match(xp.text(), /Level\s+4/);
  assert.match(xp.text(), /New Tier 2 breeds are now ready to discover/);
  assert.match(xp.text(), /Reset example/);
  assert.doesNotMatch(xp.text(), /Trainer titles|available!|Earn XP to reach/);
  assert.equal(xp.haptics.length, 1);
  assert.equal(xp.animations.length, reduced ? 0 : 3);
  xp.tick(); assert.equal(xp.haptics.length, 1, 'Rerenders do not replay celebration feedback');
  xp.press('Reset example'); assert.equal(xp.haptics.length, 1);
  assert.match(xp.text(), /\+\s*10\s+XP/);
  xp.press('See a tier unlock');
  if (!reduced) { xp.finishAnimation(); xp.finishAnimation(); xp.finishAnimation(); }
  assert.equal(xp.haptics.length, 2);
  xp.press('Reset example'); xp.press('See a tier unlock'); xp.unmount();
  assert.equal(xp.pending(), 0, 'Leaving the lesson cancels its animation');
}
assert.equal(rules.getGuidedResultMessage(1).title, 'Nice work!');
assert.equal(rules.getGuidedResultMessage(1).body, 'Correct answers earn XP. Level up to meet more breeds.');
for (let value = 0; value <= 30; value++) {
  const badge = harness('badge', false, value);
  assert.equal(badge.text().includes('🔥'), getStreakBonusXP(value) > 0, `Flame eligibility at streak ${value}`);
}
for (const reduced of [false, true]) {
  const streak = harness('streak', reduced);
  if (!reduced) {
    assert.match(streak.text(), /4/);
    assert.doesNotMatch(streak.text(), /🔥|Bonus XP!/);
    streak.tick();
    assert.equal(streak.animations.length, 1);
    assert.equal(streak.animations[0].duration, 300);
    streak.finishAnimation();
  }
  assert.match(streak.text(), /🔥\s+5/);
  assert.match(streak.text(), /\+10 Bonus XP!/);
  assert.match(streak.text(), /Wrong answers reset your streak\./);
  assert.doesNotMatch(streak.text(), /PRACTICE EXAMPLE|Build a streak|Preview|Reset example|Next up:|One more/);
  assert.equal(streak.animations.length, reduced ? 0 : 1);
  streak.tick(); assert.equal(streak.pending(), 0, 'The demo plays once without looping');
  streak.unmount();
}
const pendingStreak = harness('streak');
pendingStreak.unmount(); assert.equal(pendingStreak.pending(), 0, 'Leaving cancels the automatic demo timer');
const poppingStreak = harness('streak');
poppingStreak.tick(); poppingStreak.unmount();
assert.equal(poppingStreak.pending(), 0, 'Leaving stops the reward pop');
assert.equal(rules.getGuidedResultMessage(3).title, 'Keep your streak going 🔥');
assert.equal(rules.getGuidedResultMessage(3).body, 'Get 5 right in a row for +10 bonus XP.');
const concepts = [];
for (const first of [rules.getGuidedQuestionMessage(0), ...[1, 2, 3].map(rules.getGuidedResultMessage)]) {
  for (let message = first; message; message = message.next) if (message.demo) concepts.push(message.demo);
}
assert.deepEqual(concepts, ['streak'], 'Only the automatic streak example remains in the quick practice hints');
console.log('Tutorial concepts passed: lives, timeout, timer cleanup, XP/tier eligibility, coat completion, streak example and lesson coverage.');
