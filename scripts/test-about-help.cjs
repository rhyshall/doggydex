const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const rules = require('../lib/progression-rules');
const { config } = require('../lib/trainer-path-rules');
const element = (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } });
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.props?.children || []).flatMap(nodes)];
function load(file, bindings) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
      ImportDeclaration(p) { p.remove(); },
      ExportDefaultDeclaration(p) { p.replaceWith(p.node.declaration); },
      ExportNamedDeclaration(p) { if (p.node.declaration) p.replaceWith(p.node.declaration); else p.remove(); },
    } })],
  });
  const context = vm.createContext(bindings);
  vm.runInContext(code, context);
  return context;
}
const progression = load('lib/progression-store.js', { breedProgressRanks: {}, ...rules });
const XP_REWARDS = vm.runInContext('XP_REWARDS', progression);
const TRAINER_RANKS = vm.runInContext('TRAINER_RANKS', progression);
const help = load('lib/help-content.js', { config, XP_REWARDS, TRAINER_RANKS, ...rules });
const sections = help.getHelpSections();
assert.equal(sections.length, 7);
assert.match(sections.find(s => s.id === 'xp').paragraphs.join(' '), /20 XP in total/);
assert.match(sections.find(s => s.id === 'leaderboards').paragraphs[0], new RegExp(`Level ${config.unlockLevels[3]}`));
for (const slot of config.legendaryTier.slots) assert(!JSON.stringify(sections).includes(config.breeds[slot.breedId].name), 'No hidden Legendary names');
const changed = load('lib/help-content.js', { config: { ...config, unlockLevels: [1, 3, 5, 12] }, XP_REWARDS: { ...XP_REWARDS, CORRECT_ANSWER: 11 }, TRAINER_RANKS, ...rules }).getHelpSections();
assert.match(changed.find(s => s.id === 'leaderboards').paragraphs[0], /Level 12/);
assert.match(changed.find(s => s.id === 'xp').paragraphs[0], /21 XP in total/);

let state = null;
const routes = [], links = [];
const native = {
  React: { createElement: element }, URL, require: () => 'logo',
  View: 'View', ThemedView: 'View', ThemedText: 'Text', Pressable: 'Button', ScrollView: 'Scroll', Image: 'Image', MaterialIcons: 'Icon',
  StyleSheet: { create: value => value }, DoggyDexTheme: { colors: {}, radii: {}, shadow: {} },
  useRouter: () => ({ canGoBack: () => true, back: () => routes.push('back'), replace: route => routes.push(route), push: route => routes.push(route) }),
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
  useEffect: () => {}, useState: () => [state, next => { state = typeof next === 'function' ? next(state) : next; }],
};
const screen = load('app/help.jsx', { ...native, getHelpSections: help.getHelpSections });
const render = () => nodes(screen.HelpScreen());
const expanded = () => render().filter(n => n.props.accessibilityState?.expanded);
assert.equal(expanded().length, 0);
render().find(n => n.props.accessibilityLabel === 'Getting Started').props.onPress();
assert.equal(expanded()[0].props.accessibilityLabel, 'Getting Started');
render().find(n => n.props.accessibilityLabel === 'Playing the Quiz').props.onPress();
assert.equal(expanded().length, 1);
assert.equal(expanded()[0].props.accessibilityLabel, 'Playing the Quiz');
expanded()[0].props.onPress();
assert.equal(expanded().length, 0, 'Expanded section can be collapsed');
render().find(n => n.props.accessibilityLabel === 'Go back').props.onPress();
assert.deepEqual(routes, ['back']);

const Constants = { expoConfig: { version: '2.5.0', extra: {} } };
const about = load('app/about.jsx', { ...native, Constants, appConfig: { expo: { version: '1.0.0' } }, Linking: { openURL: async url => links.push(url) }, Platform: { OS: 'android', Version: 35 } });
let aboutNodes = nodes(about.AboutScreen());
aboutNodes.find(n => n.props.accessibilityLabel === 'Privacy Policy').props.onPress();
assert.equal(routes.at(-1), '/privacy-policy');
aboutNodes.find(n => n.props.accessibilityLabel === 'Email doggydex.support@gmail.com').props.onPress();
aboutNodes.find(n => n.props.accessibilityLabel === 'Report a Bug').props.onPress();
assert.equal(links[0], 'mailto:doggydex.support@gmail.com');
assert.equal(new URL(links[1]).searchParams.get('subject'), 'DoggyDex Bug Report');
assert.match(new URL(links[1]).searchParams.get('body'), /App version: 2.5.0/);
assert(!aboutNodes.some(n => n.props.children.includes('Coming soon')));
console.log('PASS: configuration-driven help, hidden-breed protection, single-open accordion, back navigation, support links and policy availability.');
