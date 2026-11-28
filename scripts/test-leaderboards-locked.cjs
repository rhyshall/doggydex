const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { config } = require('../lib/trainer-path-rules');
const { xpRequiredForLevel } = require('../lib/progression-rules');
function load(file, bindings) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
      ImportDeclaration(p) { p.remove(); },
      ExportNamedDeclaration(p) { if (p.node.declaration) p.replaceWith(p.node.declaration); else p.remove(); },
    } })],
  });
  const context = vm.createContext(bindings);
  vm.runInContext(code, context);
  return context;
}
const progression = load('lib/progression-store.js', { breedProgressRanks: {}, xpRequiredForLevel });
const element = (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } });
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.props?.children || []).flatMap(nodes)];
const screen = load('components/leaderboards-locked.jsx', {
  React: { createElement: element }, leaderboardAccess: require('../lib/leaderboard-access').leaderboardAccess,
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
  DoggyDexTheme: { colors: {}, radii: {} }, StyleSheet: { create: x => x },
  ActivityIndicator: 'Spinner', Pressable: 'Button', ScrollView: 'Scroll', View: 'View', MaterialIcons: 'Icon', FrostedGlassCard: 'Card', ThemedText: 'Text',
});
const render = props => nodes(screen.LeaderboardsLocked(props));
const bar = tree => tree.find(n => n.props.accessibilityRole === 'progressbar');
const targetXP = Array.from({ length: config.unlockLevels[3] - 1 }, (_, i) => xpRequiredForLevel(i + 1)).reduce((a, b) => a + b, 0);
assert(render({ loading: true }).some(n => n.type === 'Spinner'));
assert(!bar(render({ loading: true, profile: { totalXP: 500 } })));
let retried = false;
const failed = render({ error: Error('offline'), onRetry: () => { retried = true; } });
failed.find(n => n.type === 'Button').props.onPress();
assert(retried);
for (const totalXP of [undefined, -1, NaN, '100']) assert(!bar(render({ profile: { totalXP } })), 'Invalid or absent XP must not become fabricated progress');
for (const totalXP of [0, 125, targetXP - 1]) {
  const progress = bar(render({ profile: { totalXP } }));
  assert.equal(progress.props.accessibilityValue.now, Math.min(totalXP, targetXP));
  assert.equal(progress.props.accessibilityValue.max, targetXP);
}
assert.equal(bar(render({ profile: { totalXP: 0 } })).props.children[0].props.style[1].width, '0%');
assert(!bar(render({ profile: { totalXP: targetXP } })), 'At-requirement players must not be presented as locked');
const { leaderboardAccess } = require('../lib/leaderboard-access');
assert.equal(leaderboardAccess({ loading: true }).status, 'loading');
assert.equal(leaderboardAccess({}).status, 'error');
assert.equal(leaderboardAccess({ profile: { totalXP: 0 } }).status, 'locked');
assert.equal(leaderboardAccess({ profile: { leaderboardEligible: true } }).status, 'unlocked');
for (const props of [{ loading: true }, { error: Error('offline') }, {}]) {
  const text = JSON.stringify(render(props));
  assert(!text.includes('YOUR NEXT MILESTONE'));
  assert(!text.includes('Leaderboards Locked'));
}
const changedConfig = { ...config, unlockLevels: [1, 3, 5, 8, ...config.unlockLevels.slice(4)] };
const accessModule = { exports: {} };
vm.runInNewContext(fs.readFileSync('lib/leaderboard-access.js', 'utf8'), { module: accessModule, require: name => name.includes('trainer-path-rules') ? { ...require('../lib/trainer-path-rules'), config: changedConfig } : require('../lib/progression-rules') });
assert.equal(accessModule.exports.leaderboardAccess({ profile: { totalXP: 0 } }).requiredLevel, 8);
console.log('Locked milestone: loading, retry, missing/invalid XP, zero XP, partial XP and Level 7 boundary passed.');
