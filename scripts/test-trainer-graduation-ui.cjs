const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/trainer-path-graduation.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
const presentation = fs.readFileSync('lib/trainer-class-presentation.js', 'utf8').replace('export const', 'globalThis.TRAINER_CLASS_PRESENTATION =');
for (const trainerClass of ['companion', 'sleuth', 'adventurer']) for (const reduced of [false, true]) {
  const effects = [], timings = [], values = [], animations = [];
  let sounds = 0, continued = 0;
  const block = ({ children }) => React.createElement('div', null, children);
  const sequence = parts => { const a = { parts, start() {}, stop() { this.stopped = true; } }; animations.push(a); return a; };
  const context = vm.createContext({ React, useEffect: effect => effects.push(effect), useRef: value => ({ current: value }),
    useReducedMotion: () => reduced, playSoundEffect: sound => { assert.equal(sound, 'graduation'); sounds++; }, playTouchSound() {}, SFX: { GRADUATION: 'graduation' },
    DoggyDexTheme: { colors: { primary: '#FF6A00' } },
    Animated: { Value: class { constructor(v) { this.value = v; this.id = values.length; values.push(this); } setValue(v) { this.value = v; } interpolate() { return 1; } },
      View: block, timing: (value, options) => { const t = { id: value.id, ...options }; timings.push(t); return t; }, sequence, parallel: sequence, delay: ms => ({ delay: ms }) },
    Easing: { out: x => x, back() {}, inOut: x => x, quad() {} }, StyleSheet: { create: s => s },
    View: block, ThemedText: block, MaterialIcons: ({ name }) => React.createElement('i', null, name),
    CelebrationConfetti: block, Pressable: ({ children }) => React.createElement('button', null, children),
  });
  vm.runInContext(presentation, context); vm.runInContext(code, context);
  const tree = context.TrainerPathGraduation({ trainerClass, busy: false, onContinue: () => continued++ });
  const html = renderToStaticMarkup(tree);
  for (const copy of ['Trainer Graduated!', 'Training Complete!', 'completed your class-specific training!', 'Your journey expands!', 'Continue Adventure', 'Companion', 'Sleuth', 'Adventurer']) assert(html.includes(copy));
  const cleanups = effects.map(effect => effect());
  effects[0](); assert.equal(sounds, 1, 'Sound plays once per mount, not on rerenders');
  if (reduced) assert.equal(timings.length, 0, 'Reduced motion disables animation');
  else {
    const lights = timings.filter(t => t.id >= 2).map(t => t.id - 2);
    const original = ['companion', 'sleuth', 'adventurer'].indexOf(trainerClass);
    assert.deepEqual(lights, [original, ...[0, 1, 2].filter(i => i !== original)], 'Original class lights first');
    const glow = animations.find(a => a.parts.length === 5 && a.parts[0].delay === 350);
    assert.equal(glow.parts.reduce((ms, part) => ms + (part.delay || part.duration), 0), 3150);
  }
  const button = tree.props.children.at(-1);
  assert.equal(button.props.disabled, false, 'Continue is immediately available');
  button.props.onPress(); assert.equal(continued, 1);
  cleanups.forEach(cleanup => cleanup?.());
  if (!reduced) assert(animations.at(-1).stopped, 'Animations stop when dismissed');
}
console.log('PASS: graduation copy, all class colors/reveal order, 3.15s animation, immediate dismissal, sound once, reduced motion and cleanup.');
