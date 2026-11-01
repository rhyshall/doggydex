const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const React = require('react');
const { getStreakBonusXP } = require('../lib/progression-rules');
let animation;
const group = type => children => ({ type, children, start() { animation = this; }, stop() {} });
const Animated = {
  Value: class { constructor(value) { this.initial = value; } setValue(value) { this.initial = value; } },
  sequence: group('sequence'), parallel: group('parallel'), delay: duration => ({ type: 'delay', duration }),
  timing: (value, config) => ({ type: 'timing', initial: value.initial, ...config }), View: 'AnimatedView',
};
const source = babel.transformSync(fs.readFileSync('components/quiz-xp-reward.jsx', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { if (p.node.declaration) p.replaceWith(p.node.declaration); else p.remove(); },
  } })],
}).code;
const context = vm.createContext({
  POINTS_DELAY: 250, STREAK_POINTS_DELAY: 300, POINTS_DURATION: 530, Date: { now: () => 0 },
  React, Animated, Easing: { cubic: 'cubic', quad: 'quad', out: x => `out-${x}`, inOut: x => `inOut-${x}` },
  useRef: value => ({ current: value }), useEffect: fn => fn(), forwardRef: fn => fn,
  StyleSheet: { create: x => x }, View: 'View', Text: 'Text', MaterialIcons: 'Icon', PointAward: 'PointAward', getStreakBonusXP,
  DoggyDexTheme: { colors: {}, radii: {} }, quizStyles: { correctReveal: {} },
});
vm.runInContext(source, context);
for (const reduceMotion of [false, true]) {
  let reference;
  for (const streak of [1, 5, 10, 15, 20]) {
    const element = context.FloatingPointAward({ position: {
      startedAt: 0, milestone: getStreakBonusXP(streak) > 0, streak, bonusXP: getStreakBonusXP(streak), pointsLeft: 12, pointsTop: 80, pointsWidth: 100,
    }, reduceMotion });
    const timing = JSON.parse(JSON.stringify(animation));
    assert.equal(timing.children.shift().duration, 250, 'Streak points appear at exactly the same time as +10');
    if (streak === 1) reference = timing;
    else {
      const expected = structuredClone(reference);
      expected.children[0].children[0].children[1].duration += 600;
      expected.children[0].children[2].duration += 600;
      assert.deepEqual(timing, expected, 'Streak awards hold for 600ms longer with unchanged entrance and fade');
    }
    assert.equal(element.props.children.props.children.props.bonusXP, getStreakBonusXP(streak), 'Streak points include the base and bonus XP');
  }
}
console.log('Point awards: streak amounts stay visible 600ms longer; +10, entrance and fade timing remain unchanged, including reduced motion.');

const starter = context.FloatingPointAward({ position: { startedAt: 0, bonusXP: 0, starterBonusXP: 10, pointsLeft: 12, pointsTop: 80, pointsWidth: 100 }, reduceMotion: false });
assert.equal(starter.props.children.props.children.type, 'PointAward', 'Starter bonus is presented once through the confirmed reward queue');
assert.equal(starter.props.children.props.children.props.bonusXP, 0, 'Normal +10 remains separate from starter XP');
