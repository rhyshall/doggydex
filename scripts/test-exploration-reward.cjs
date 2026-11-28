const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/leaderboard-unlock-celebration.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
for (const exploration of [false, true]) for (const reduced of [false, true]) {
  const effects = [], sounds = [];
  let continued = 0;
  const block = ({ children }) => React.createElement('div', null, children);
  const context = vm.createContext({ React, useEffect: effect => effects.push(effect), useRef: value => ({ current: value }),
    useReducedMotion: () => reduced, playSoundEffect: sound => sounds.push(sound), SFX: { LEADERBOARDS_UNLOCK: 'leaderboards' },
    DoggyDexTheme: { colors: { primary: '#FF6A00' } },
    Animated: { Value: class { setValue() {} interpolate() { return 1; } }, View: block,
      timing: () => ({}), parallel: () => ({ start() {}, stop() {} }) },
    Easing: { out: x => x, back() {}, cubic() {} }, StyleSheet: { create: s => s },
    View: block, ThemedText: block, MaterialIcons: () => null, Pressable: block,
  });
  vm.runInContext(code, context);
  const tree = context.LeaderboardUnlockCelebration({ exploration, busy: false, onContinue: () => continued++ });
  const html = renderToStaticMarkup(tree);
  assert(html.includes(exploration ? 'New Exploration Skill Unlocked!' : 'Leaderboards Unlocked'));
  assert.equal(html.includes('Previous quiz scores'), !exploration);
  const cleanups = effects.map(effect => effect());
  effects[0](); assert.deepEqual(sounds, ['leaderboards'], 'Same cue, exactly once despite effect replay');
  tree.props.children.at(-1).props.onPress(); assert.equal(continued, 1);
  cleanups.forEach(cleanup => cleanup?.());
}
// Legacy receipt-based celebrations also retain the tier interruption until
// the exploration reward is dismissed, and skip already eligible players.
const callbacks = [], state = [];
const context = vm.createContext({ eligibleTier: require('../lib/trainer-path-rules').eligibleTier,
  useState: initial => [initial, value => state.push(value)], useRef: current => ({ current }),
  useCallback: fn => fn, useEffect: effect => callbacks.push(effect) });
vm.runInContext(fs.readFileSync('hooks/use-tier-unlock-celebrations.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export function', 'function'), context);
const flow = context.useTierUnlockCelebrations('player', true);
callbacks.forEach(effect => effect());
(async () => {
  const pending = flow.show({ previousLevel: 12, level: 13, tierUnlocks: [] });
  assert.equal(state.at(-1).exploration, true);
  flow.advance(); assert.equal(await pending, true); assert.equal(state.at(-1), null);
  await flow.show({ previousLevel: 13, level: 14, tierUnlocks: [] });
  assert.equal(state.at(-1), null);
  console.log('PASS: exploration/leaderboard copy, shared sound once, reduced motion, dismissal, legacy Tier 6 interruption and existing-player suppression.');
})().catch(error => { console.error(error); process.exitCode = 1; });
