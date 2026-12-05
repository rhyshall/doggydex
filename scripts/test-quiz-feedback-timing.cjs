const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { getStreakBonusXP } = require('../lib/progression-rules');
const code = babel.transformSync(fs.readFileSync('components/quiz-xp-reward.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { if (p.node.declaration) p.replaceWith(p.node.declaration); else p.remove(); },
  } })],
}).code;
const element = (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } });
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.props?.children || []).flatMap(nodes)];

// Exercise both quiz layouts' real visibility expressions with a notification
// already active, as well as the screen states that must still hide points.
const quizSource = fs.readFileSync('app/quiz.js', 'utf8');
const pointGates = [];
babel.transformSync(quizSource, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] }, plugins: [() => ({ visitor: {
  JSXOpeningElement(path) {
    if (path.node.name.name !== 'QuizXpReward') return;
    const expression = path.node.attributes.find(a => a.name?.name === 'showPoints').value.expression;
    pointGates.push(quizSource.slice(expression.start, expression.end));
  },
} })] });
assert.equal(pointGates.length, 2);
for (const gate of pointGates) {
  const activeQuiz = { guided: false, rewardPresentationBusy: true, isQuizFocused: true, appActive: true,
    showGameOver: false, showExitConfirm: false, trainerFlow: { blocked: false }, tierCelebration: null };
  assert.equal(vm.runInNewContext(gate, activeQuiz), true, 'An active notification must not suppress answer points');
  for (const blocked of [{ guided: true }, { isQuizFocused: false }, { appActive: false }, { showGameOver: true },
    { showExitConfirm: true }, { trainerFlow: { blocked: true } }, { tierCelebration: {} }]) {
    assert.equal(Boolean(vm.runInNewContext(gate, { ...activeQuiz, ...blocked })), false);
  }
}

function harness({ reduceMotion = false, animationLag = 0 } = {}) {
  let now = 0, id = 0, cursor = 0, dirty = false;
  let slots = [];
  const effects = [], timers = new Map(), sounds = [], animations = [], timings = [], delays = [], curves = [], activity = [], children = new Map();
  const later = (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id; };
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const useEffect = (fn, deps) => {
    const index = cursor++;
    const frame = slots;
    if (!same(frame[index]?.deps, deps)) effects.push(() => { frame[index]?.cleanup?.(); frame[index] = { deps, cleanup: fn() }; });
  };
  const animation = duration => {
    let timer;
    return { duration, start(done) { animations.push(duration); if (done) timer = later(() => done({ finished: true }), duration + animationLag); }, stop() { timers.delete(timer); } };
  };
  const ctx = vm.createContext({
    React: { createElement: element }, Date: { now: () => now }, setTimeout: later, clearTimeout: id => timers.delete(id),
    useRef: current => { const index = cursor++; return slots[index] || (slots[index] = { current }); },
    useState: initial => {
      const index = cursor++; if (!slots[index]) slots[index] = { value: initial };
      return [slots[index].value, next => { const value = typeof next === 'function' ? next(slots[index].value) : next; if (!Object.is(value, slots[index].value)) { slots[index].value = value; dirty = true; } }];
    },
    useEffect, useLayoutEffect: useEffect,
    useSafeAreaInsets: () => ({ bottom: 34 }),
    useCallback: (fn, deps) => { const index = cursor++; if (!same(slots[index]?.deps, deps)) slots[index] = { deps, fn }; return slots[index].fn; },
    useImperativeHandle: (ref, fn) => { ref.current = fn(); }, forwardRef: fn => fn, memo: fn => fn,
    Animated: {
      Value: class { constructor(value) { this.value = value; this.writes = []; } setValue(value) { this.value = value; this.writes.push(value); } stopAnimation() {} interpolate(config) { curves.push(config); return { config, interpolate: this.interpolate }; } }, View: 'AnimatedView',
      sequence: steps => animation(steps.reduce((sum, step) => sum + step.duration, 0)),
      parallel: steps => animation(Math.max(...steps.map(step => step.duration))),
      timing: (_, options) => { timings.push(options); return animation(options.duration); }, delay: duration => { delays.push(duration); return animation(duration); },
    },
    Easing: { linear: x => x, cubic: x => x * x * x, out: fn => x => 1 - fn(1 - x), inOut: fn => x => x < 0.5 ? fn(x * 2) / 2 : 1 - fn((1 - x) * 2) / 2 }, StyleSheet: { create: x => x, absoluteFillObject: {} },
    View: 'View', Text: 'Text', Image: 'Image', PointAward: 'PointAward', StreakBadge: 'StreakBadge', MaterialIcons: 'Icon',
    DoggyDexTheme: { colors: {} }, getStreakBonusXP, SFX: { STREAK: 'streak' }, HAPTIC: {}, triggerHaptic() {},
    playSoundEffect: sound => sounds.push([sound, now]),
  });
  vm.runInContext(fs.readFileSync('lib/quiz-reward-presentation.js', 'utf8').replace(/export /g, '') + '\n' + code, ctx);
  const control = { current: null };
  let questionKey = {};
  // Mount extracted floating components with their own hook state. A shallow
  // element tree cannot observe the badge or animation-completion callbacks.
  const expand = (node, active) => {
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      const key = `${node.type.name}:${node.props.key}`;
      active.add(key);
      if (!children.has(key)) children.set(key, []);
      const parent = slots, parentCursor = cursor;
      slots = children.get(key); cursor = 0;
      const rendered = node.type(node.props);
      effects.splice(0).forEach(fn => fn());
      slots = parent; cursor = parentCursor;
      return { ...node, props: { ...node.props, children: [expand(rendered, active)] } };
    }
    return { ...node, props: { ...node.props, children: (node.props?.children || []).map(child => expand(child, active)) } };
  };
  const render = () => {
    let tree;
    do { dirty = false; cursor = 0; tree = vm.runInContext('QuizXpReward', ctx)({ questionKey, reduceMotion, onActivityChange: active => activity.push(active) }, control); effects.splice(0).forEach(fn => fn()); } while (dirty);
    tree.props.ref.current = { measureInWindow: fn => fn(0, 0, 400, 800) };
    const active = new Set();
    tree = expand(tree, active);
    for (const [key, frame] of children) if (!active.has(key)) {
      frame.forEach(slot => slot?.cleanup?.()); children.delete(key);
    }
    return tree;
  };
  render();
  return { control, render, sounds, animations, timings, delays, curves, activity, setReducedMotion: value => { reduceMotion = value; return render(); }, changeQuestion: () => { questionKey = {}; return render(); },
    tick(ms) {
      const end = now + ms;
      while (true) {
        const entry = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!entry) break;
        timers.delete(entry[0]); now = entry[1].at; entry[1].fn();
      }
      now = end;
    },
  };
}

(async () => {
  for (const streak of [1, 4, 5, 6, 9, 10, 15, 20, 25, 30]) {
    const h = harness();
    const id = h.control.current.show({ measureInWindow: fn => fn(20, 300, 160, 180) }, {
      streak, bonusXP: getStreakBonusXP(streak), milestoneAnchor: { measureInWindow: fn => fn(20, 100, 340, 64) },
    });
    const tree = h.render();
    const badge = nodes(tree).find(n => n.type === 'StreakBadge');
    assert.equal(Boolean(badge), streak % 5 === 0, 'Only multiples of five have prominent feedback');
    const points = nodes(tree).find(n => n.type?.name === 'FloatingPointAward');
    assert.equal(points.props.position.pointsTop, 270, 'Base +10 stays 30px above the selected card');
    if (badge) {
      const pop = h.curves.find(curve => curve.outputRange[0] === 0.9);
      assert(pop, 'The streak entrance starts at 90% scale');
      assert.equal(Math.max(...pop.outputRange), 1.1, 'The streak pop peaks at 110%');
      assert.equal(pop.inputRange[pop.outputRange.indexOf(1.1)] - 30, 120, 'Quick expansion takes 120ms after the reward cue');
      assert.equal(pop.inputRange.at(-1) - 30, 280, 'The streak settles within 280ms');
      assert.equal(pop.outputRange.at(-1), 1);
      const starts = h.animations.length;
      h.render(); h.render();
      assert.equal(h.animations.length, starts, 'A streak pop does not restart on unrelated renders');
      assert.equal(h.curves.filter(c => c.inputRange[1] === 30 && c.outputRange[0] === 0 && c.outputRange[1] === 0 && c.outputRange.at(-1) === 0).length, 2, 'Both native opacity timelines hold at zero until the shared 30ms cue');
      assert.equal(badge.props.compact, undefined);
      assert.equal(badge.props.withShadow, false, 'The fading streak must not leave a separately elevated shadow');
      assert.equal(points.props.position.top, 82, 'Streak badge uses the stable mascot region above the question');
      let finished = false;
      const done = h.control.current.whenFinished(id).then(() => { finished = true; });
      h.tick(29); assert.deepEqual(h.sounds, []);
      h.tick(1); assert.deepEqual(h.sounds, [['streak', 30]]);
      h.tick(1129); await Promise.resolve(); assert.equal(finished, false);
      h.tick(1); await done; assert.equal(finished, true, 'Point completion occurs at 1160ms with points and streak starting together');
      assert(nodes(h.render()).some(n => n.type === 'StreakBadge'), 'Badge remains until its own 1520ms lifetime');
      h.tick(360);
      assert(!nodes(h.render()).some(n => n.type === 'StreakBadge'));
      assert.equal(points.props.position.layerOpacity.value, 0, 'Natural completion hides the parent before native child nodes detach');
      h.render(); h.tick(1000); assert.equal(h.sounds.length, 1);
      assert.equal(points.props.position.layerOpacity.value, 0, 'The completed layer never becomes visible again');
    } else { h.tick(2000); assert.deepEqual(h.sounds, []); }
  }
  const stable = harness();
  const stableId = stable.control.current.show({ measureInWindow: fn => fn(20, 300, 160, 180) }, { streak: 1 });
  stable.render();
  const starts = stable.animations.length;
  const configs = stable.curves.length;
  for (let i = 0; i < 20; i++) { stable.tick(20); stable.render(); }
  stable.setReducedMotion(true);
  assert.equal(stable.animations.length, starts, 'Unrelated renders and preference changes cannot restart a visible reward');
  assert.equal(stable.curves.length, configs, 'Native curve nodes are built once per event');
  const clock = stable.timings.find(t => t.duration === 780);
  assert(clock?.useNativeDriver && clock.isInteraction === false, 'One native timeline owns delay, entry, hold and exit without blocking interactions');
  assert(!stable.delays.includes(250), 'No JS timer launches the point entrance');
  for (const curve of stable.curves) {
    assert(curve.inputRange.every((value, i) => i === 0 || value > curve.inputRange[i - 1]), 'Native interpolation ranges stay strictly increasing');
  }
  stable.tick(380); stable.render();
  assert.equal(await stable.control.current.whenFinished(stableId), true);
  assert.deepEqual(stable.activity, [false, true, false], 'Activity changes exactly once at entry and completion');
  const canceled = harness();
  const id = canceled.control.current.show({ measureInWindow: fn => fn(20, 300, 160, 180) }, { streak: 5, bonusXP: 10 });
  canceled.render(); const done = canceled.control.current.whenFinished(id);
  canceled.tick(20); canceled.changeQuestion(); canceled.tick(2000);
  assert.deepEqual(canceled.sounds, []); assert.equal(await done, false, 'Canceled feedback cannot leak into the next question');
  const coat = harness();
  const coatId = coat.control.current.show({ measureInWindow: fn => fn(20, 300, 160, 180) }, { streak: 1 });
  coat.render();
  coat.control.current.showCoat(coatId, 'Mahogany & White');
  const toast = () => nodes(coat.render()).find(n => n.props.accessibilityLabel === 'New coat discovered: Mahogany & White');
  assert(toast());
  coat.control.current.show({ measureInWindow: fn => fn(20, 300, 160, 180) }, { streak: 2 });
  assert(nodes(coat.render()).some(n => n.type === 'PointAward'), 'A new correct answer displays points while the coat notification is visible');
  assert(toast(), 'Displaying points must preserve the existing notification');
  assert(toast().props.style[1].left >= 0);
  assert(toast().props.style[1].left + toast().props.style[1].width <= 400, 'Named notification stays inside the viewport');
  assert(toast().props.style[1].top < 300, 'Named notification remains above the selected card');
  coat.tick(780); coat.changeQuestion();
  assert(toast(), 'Question handoff must not cut short the independent coat toast');
  coat.tick(519); assert(toast());
  coat.tick(1); assert.equal(toast(), undefined, 'Toast removes itself at 1.3 seconds');
  coat.control.current.showCoat(coatId, 'Mahogany & White');
  assert.equal(toast(), undefined, 'An obsolete answer cannot replay its toast');
  const overlap = harness();
  const card = { measureInWindow: fn => fn(20, 300, 160, 180) };
  const previous = overlap.control.current.show(card, { streak: 5, bonusXP: getStreakBonusXP(5) });
  const outgoing = nodes(overlap.render()).find(n => n.type?.name === 'FloatingPointAward').props.position;
  outgoing.layerOpacity.setValue(0);
  outgoing.layerTranslateY.setValue(-7);
  const previousDone = overlap.control.current.whenFinished(previous);
  overlap.tick(830);
  overlap.control.current.show(card, { streak: 6, bonusXP: 0 });
  assert(nodes(overlap.render()).some(n => n.type === 'StreakBadge'), 'Previous reward remains mounted for its exit fade');
  overlap.tick(219);
  assert(nodes(overlap.render()).some(n => n.type === 'StreakBadge'));
  overlap.tick(1);
  assert.equal(nodes(overlap.render()).find(n => n.type === 'StreakBadge'), undefined, 'Replacement follows a 220ms fade without holding up the question');
  const incoming = nodes(overlap.render()).find(n => n.type?.name === 'FloatingPointAward').props.position;
  assert.notEqual(incoming.layerOpacity, outgoing.layerOpacity, 'New rewards must never reuse the outgoing native opacity node');
  assert.notEqual(incoming.layerTranslateY, outgoing.layerTranslateY);
  assert.equal(outgoing.layerOpacity.value, 0, 'Detached reward stays invisible, even if native removal lags behind the next commit');
  assert.equal(outgoing.layerTranslateY.value, -7, 'Outgoing reward cannot jump back to its starting position');
  assert.deepEqual(overlap.activity, [false, true], 'Consecutive rewards must not briefly release the presentation gate');
  assert.equal(incoming.layerOpacity.value, 1);
  assert.equal(incoming.layerTranslateY.value, 0);
  assert.equal(await previousDone, false, 'Replacing an award cancels its pending completion');
  overlap.tick(690);
  assert.equal(nodes(overlap.render()).find(n => n.type === 'StreakBadge'), undefined);
  assert.deepEqual(overlap.sounds, [['streak', 30]]);
  const delayed = harness({ animationLag: 80 });
  delayed.control.current.show(card, { streak: 5, bonusXP: 10 }); delayed.render();
  delayed.tick(1520);
  assert(nodes(delayed.render()).some(n => n.type === 'StreakBadge'), 'Slow native completion cannot be cut off by a wall-clock timer');
  assert.equal(nodes(delayed.render()).find(n => n.type?.name === 'FloatingStreakBadge').props.position.top, 180, 'Streak badge remains anchored during native completion lag');
  delayed.tick(80);
  assert(!nodes(delayed.render()).some(n => n.type === 'StreakBadge'));
  assert(delayed.timings.filter(t => t.duration === 220).every(t => t.toValue === 0 || t.toValue === -7), 'Exit changes opacity/translation, never scale');
  const reduced = harness({ reduceMotion: true });
  reduced.control.current.show(card, { streak: 5, bonusXP: 10 }); reduced.render();
  assert(reduced.curves.every(c => c.outputRange.every(value => value >= 0 && value <= 1)), 'Reduced motion keeps position and scale fixed');
  reduced.tick(600);
  reduced.control.current.show(card, { streak: 6 }); reduced.render();
  reduced.tick(100);
  reduced.control.current.show(card, { streak: 7 }); reduced.render();
  reduced.tick(120);
  const latest = nodes(reduced.render()).find(n => n.type?.name === 'FloatingPointAward');
  assert.equal(latest.props.position.streak, 7, 'Only the latest consecutive answer survives the replacement fade');
  reduced.tick(2000);
  assert(!nodes(reduced.render()).some(n => n.type === 'PointAward'), 'Consecutive rewards leave no stale overlays');
  console.log('Feedback timeline: mounted child animations, milestone amounts, 30ms cue, 1160ms points, 1520ms badge, rapid-answer replacement, coat lifetime and cancellation passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
