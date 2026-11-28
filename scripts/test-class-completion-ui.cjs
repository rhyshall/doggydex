const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/class-completion-celebration.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
const presentation = fs.readFileSync('lib/trainer-class-presentation.js', 'utf8').replace('export const', 'globalThis.TRAINER_CLASS_PRESENTATION =');
for (const trainerClass of ['companion', 'sleuth', 'adventurer', 'all']) for (const reduced of [false, true]) {
  const effects = [], sounds = [];
  let continued = 0;
  const block = ({ children }) => React.createElement('div', null, children);
  const context = vm.createContext({ React, useEffect: effect => effects.push(effect), useRef: value => ({ current: value }),
    useReducedMotion: () => reduced, playSoundEffect: sound => sounds.push(sound), SFX: { GRADUATION: 'graduation' },
    StyleSheet: { create: s => s, absoluteFill: {} }, View: block, ThemedText: block,
    MaterialIcons: () => null, MaterialCommunityIcons: ({ name }) => React.createElement('i', null, name),
    CelebrationConfetti: ({ reduceMotion }) => { assert.equal(reduceMotion, reduced); return null; }, Pressable: block,
  });
  vm.runInContext(presentation, context); vm.runInContext(code, context);
  const props = { trainerClass, legendaryNames: trainerClass === 'all' ? ['Kai Ken', 'Hokkaido'] : ['Mystery Legend'], busy: false, onContinue: () => continued++ };
  const tree = context.ClassCompletionCelebration(props);
  const html = renderToStaticMarkup(tree);
  assert(html.includes('Complete!') && html.includes('every regular breed'));
  assert.equal(html.includes('A legendary breed awaits!'), trainerClass !== 'all');
  assert.equal(html.includes('A mysterious legendary breed can now appear in your quiz. Identify it correctly to add it to your DoggyDex!'), trainerClass !== 'all');
  if (trainerClass === 'all') {
    for (const label of ['Companion Complete', 'Sleuth Complete', 'Adventurer Complete']) assert(html.includes(label));
    assert(html.includes('An incredible achievement worthy of a true DoggyDex champion!'));
  }
  for (const name of props.legendaryNames) assert(!html.includes(name), 'Legendary identities must stay hidden for every class');
  assert.equal(html.includes('?'), trainerClass !== 'all', 'Only individual milestones show the mystery hint');
  assert.equal(html.includes('dog-side'), trainerClass !== 'all');
  assert(html.includes('Keep Exploring'));
  effects.forEach(effect => effect()); effects[0]();
  assert.deepEqual(sounds, ['graduation'], 'Graduation cue plays once, never the legendary unlock cue');
  const button = tree.props.children.at(-1);
  assert.equal(button.props.disabled, false); button.props.onPress(); assert.equal(continued, 1);
  assert.equal(context.ClassCompletionCelebration({ ...props, busy: true }).props.children.at(-1).props.disabled, true);
}
console.log('PASS: class-specific milestone copy, silhouette hint, shared legends, graduation cue once, reduced motion and saving state');
