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

function harness() {
  let now = 0, id = 0, cursor = 0, dirty = false;
  let slots = [];
  const effects = [], timers = new Map(), sounds = [], animations = [], children = new Map();
  const later = (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id; };
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const useEffect = (fn, deps) => {
    const index = cursor++;
    const frame = slots;
    if (!same(frame[index]?.deps, deps)) effects.push(() => { frame[index]?.cleanup?.(); frame[index] = { deps, cleanup: fn() }; });
  };
  const animation = duration => {
    let timer;
    return { duration, start(done) { animations.push(duration); if (done) timer = later(() => done({ finished: true }), duration); }, stop() { timers.delete(timer); } };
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
    useImperativeHandle: (ref, fn) => { ref.current = fn(); }, forwardRef: fn => fn,
    Animated: {
      Value: class { setValue() {} stopAnimation() {} interpolate() { return 0; } }, View: 'AnimatedView',
      sequence: steps => animation(steps.reduce((sum, step) => sum + step.duration, 0)),
      parallel: steps => animation(Math.max(...steps.map(step => step.duration))),
      timing: (_, options) => animation(options.duration), delay: duration => animation(duration),
    },
    Easing: { out: x => x, inOut: x => x }, StyleSheet: { create: x => x, absoluteFillObject: {} },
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
    do { dirty = false; cursor = 0; tree = vm.runInContext('QuizXpReward', ctx)({ questionKey }, control); effects.splice(0).forEach(fn => fn()); } while (dirty);
    tree.props.ref.current = { measureInWindow: fn => fn(0, 0, 400, 800) };
    const active = new Set();
    tree = expand(tree, active);
    for (const [key, frame] of children) if (!active.has(key)) {
      frame.forEach(slot => slot?.cleanup?.()); children.delete(key);
    }
    return tree;
  };
  render();
  return { control, render, sounds, animations, changeQuestion: () => { questionKey = {}; return render(); },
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
      assert.equal(badge.props.compact, undefined);
      assert.equal(points.props.position.top, 180, 'Original badge sits above the selected answer');
      let finished = false;
      const done = h.control.current.whenFinished(id).then(() => { finished = true; });
      h.tick(29); assert.deepEqual(h.sounds, []);
      h.tick(1); assert.deepEqual(h.sounds, [['streak', 30]]);
      h.tick(1349); await Promise.resolve(); assert.equal(finished, false);
      h.tick(1); await done; assert.equal(finished, true, 'Point completion occurs at 1380ms with the bonus hold');
      assert(nodes(h.render()).some(n => n.type === 'StreakBadge'), 'Badge remains until its own 1520ms lifetime');
      h.tick(140);
      assert(!nodes(h.render()).some(n => n.type === 'StreakBadge'));
      h.render(); h.tick(1000); assert.equal(h.sounds.length, 1);
    } else { h.tick(2000); assert.deepEqual(h.sounds, []); }
  }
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
  const previous = overlap.control.current.show(card, { streak: 5, bonusXP: getStreakBonusXP(5) }); overlap.render();
  const previousDone = overlap.control.current.whenFinished(previous);
  overlap.tick(830);
  overlap.control.current.show(card, { streak: 6, bonusXP: 0 });
  assert.equal(nodes(overlap.render()).find(n => n.type === 'StreakBadge'), undefined, 'Rapid answers replace obsolete feedback without blocking play');
  assert.equal(await previousDone, false, 'Replacing an award cancels its pending completion');
  overlap.tick(690);
  assert.equal(nodes(overlap.render()).find(n => n.type === 'StreakBadge'), undefined);
  assert.deepEqual(overlap.sounds, [['streak', 30]]);
  console.log('Feedback timeline: mounted child animations, milestone amounts, 30ms cue, 1380ms points, 1520ms badge, rapid-answer replacement, coat lifetime and cancellation passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
