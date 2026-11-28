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
const topicText = id => sections.find(s => s.id === id).topics.map(topic => topic.text).join(' ');
const rewards = sections.find(s => s.id === 'xp').topics[0].rewards;
const streakTopic = sections.find(s => s.id === 'xp').topics[1];
assert.equal(streakTopic.heading, 'Streak Bonuses');
assert.deepEqual(Array.from(streakTopic.rewards, row => row.reward), [5, 10, 15, 20].map(streak => '+' + rules.getStreakBonusXP(streak) + ' XP'));
assert.match(streakTopic.rewards[3].action, /every 5 more/);
for (let streak = 21; streak <= 100; streak++) {
  assert.equal(rules.getStreakBonusXP(streak), streak % 5 === 0 ? 40 : 0, 'Documented recurring milestone matches gameplay');
}
assert(streakTopic.text.includes('Answer correctly in a row to earn bonus XP. A wrong answer resets your streak.'));
assert(streakTopic.text.includes('added to your regular answer XP'));
assert.deepEqual(Array.from(rewards, row => row.reward), [
  XP_REWARDS.CORRECT_ANSWER, rules.getStarterBonusXP({ firstDiscovery: { breedId: 'starter', isFirstDog: true } }, 'starter'),
  XP_REWARDS.NEW_BREED, XP_REWARDS.NEW_COAT,
].map(value => '+' + value + ' XP'), 'Published rewards match gameplay');
assert.match(topicText('xp'), new RegExp('Level ' + TRAINER_RANKS.find(rank => rank.minLevel > 1).minLevel));
assert(topicText('leaderboards').includes('Level ' + config.unlockLevels[3] + ' (Tier 4)'));
assert.match(topicText('tiers'), new RegExp('through ' + config.unlockLevels.length + ' tiers'));
assert(topicText('quiz').includes('+' + rules.getStreakBonusXP(5) + ' XP for a 5-answer streak'));
for (const slot of config.legendaryTier.slots) assert(!JSON.stringify(sections).includes(config.breeds[slot.breedId].name), 'No hidden Legendary names');
assert(!/Firebase|syncing|synchronization|pending answers/i.test(JSON.stringify(sections)));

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
for (const section of sections) {
  render().find(n => n.props.accessibilityLabel === section.title).props.onPress();
  const visible = render();
  for (const topic of section.topics) {
    assert(visible.some(n => n.props.accessibilityRole === 'header' && n.props.children.includes(topic.heading)));
    assert(visible.some(n => n.props.children.includes(topic.text)));
  }
}
render().find(n => n.props.accessibilityLabel === 'XP, Levels & Ranks').props.onPress();
for (const row of rewards) {
  assert(render().some(n => n.props.children.includes(row.action)));
  const value = render().find(n => n.props.children.includes(row.reward));
  assert(value.props.style.some(style => style.textAlign === 'right'), 'XP values align right');
}
render().find(n => n.props.accessibilityLabel === 'Go back').props.onPress();
assert.deepEqual(routes, ['back']);

const Constants = { expoConfig: { version: '2.5.0', extra: {} } };
const about = load('app/about.jsx', { ...native, Constants, appConfig: { expo: { version: '1.0.0' } }, Linking: { openURL: async url => links.push(url) }, Platform: { OS: 'android', Version: 35 } });
let aboutNodes = nodes(about.AboutScreen());
aboutNodes.find(n => n.props.accessibilityLabel === 'Privacy Policy').props.onPress();
assert.equal(routes.at(-1), '/privacy-policy');
aboutNodes.find(n => n.props.accessibilityLabel === 'Email Support: doggydex.support@gmail.com').props.onPress();
aboutNodes.find(n => n.props.accessibilityLabel === 'Report a Bug').props.onPress();
assert.equal(links[0], 'mailto:doggydex.support@gmail.com');
assert.equal(new URL(links[1]).searchParams.get('subject'), 'DoggyDex Bug Report');
assert.match(new URL(links[1]).searchParams.get('body'), /App version: 2.5.0/);
assert(!aboutNodes.some(n => n.props.children.includes('Coming soon')));
console.log('PASS: concise help rule consistency, hidden-breed protection, single-open accordion, back navigation, support links and policy availability.');
