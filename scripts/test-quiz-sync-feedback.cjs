const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window; global.document = dom.window.document; global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const h = React.createElement;
const root = createRoot(document.getElementById('root'));
const timers = new Map(), sounds = [], acks = [];
const discoveries = [];
const starterRewards = [];
const onStarterBonus = (receipt, complete) => starterRewards.push({ id: receipt.operation.id, complete });
let mascotBounces = 0;
const onLevelUp = () => { mascotBounces++; };
const onDiscovery = (receipt, complete) => discoveries.push({ id: receipt.operation.id, complete });
let timerId = 0, enabled = true, allowDiscovery = true, allowPresentation = false;
let snapshot = { receipts: [
  { operation: { id: 'first', answer: { breedName: 'Beagle' } }, reward: { starterBonusXP: 10, isNewBreed: true, didLevelUp: true, previousLevel: 1, level: 3 } },
  { operation: { id: 'second', answer: { breedName: 'Pug' } }, reward: { newlyUnlockedCoats: ['pug_fawn'] } },
] };
const view = ({ children, pointerEvents }) => h('div', { 'data-pointer': pointerEvents }, children);
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/quiz-sync-feedback.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(path) { path.remove(); }, ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })],
});
const context = vm.createContext({ React, ...React, useQuizSync: () => snapshot,
  TrainerRankCelebration: ({ rank, onContinue }) => h('button', { onClick: onContinue }, rank.name),
  View: view, ThemedText: view, StyleSheet: { create: value => value },
  MaterialIcons: () => null, useWindowDimensions: () => ({ width: 320 }), useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
  Easing: { out: value => value, back: () => ({}) },
  Animated: { Value: class { setValue() {} interpolate() { return 1; } }, View: view, Text: view,
    sequence: () => ({ start() {}, stop() {} }), timing: () => ({}), delay: () => ({}) },
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
  setTimeout: (fn, ms) => { timers.set(++timerId, { fn, ms }); return timerId; }, clearTimeout: id => timers.delete(id),
  SFX: { DISCOVERY: 'discovery', LEVEL_UP: 'level', RANK_UP: 'rank' }, HAPTIC: {}, triggerHaptic() {}, playSoundEffect: sound => sounds.push(sound),
  quizSync: { acknowledge: async (_, id) => {
    acks.push(id);
    snapshot = { receipts: snapshot.receipts.map(item => item.operation.id === id ? { ...item, presented: true } : item) };
    render();
  } },
});
vm.runInContext(fs.readFileSync('lib/quiz-sync-presentation.js', 'utf8').replace(/export /g, '') + '\n' + code, context);
let finishTier;
const tierPresentations = [];
const onLevelUpComplete = receipt => { tierPresentations.push(receipt.operation.id); return new Promise(resolve => { finishTier = resolve; }); };
const render = () => root.render(h(context.ConfirmedQuizFeedback, { uid: 'player', enabled, anchored: true, allowPresentation, onDiscovery, allowDiscovery, onLevelUp, onStarterBonus, onLevelUpComplete }));
const advance = async () => React.act(async () => {
  const [id, timer] = [...timers.entries()][0];
  assert.equal(timer.ms, 4000); timers.delete(id); timer.fn();
});
(async () => {
  await React.act(async () => render());
  assert.equal(starterRewards.length, 0, 'Confirmed rewards wait for immediate XP feedback');
  assert.equal(timers.size, 0, 'Waiting for XP cannot start celebration timers');
  allowPresentation = true; await React.act(async () => render());
  assert.equal(document.body.textContent, '', 'Discoveries never appear in the mascot bubble');
  assert.deepEqual(starterRewards.map(item => item.id), ['first']);
  assert.deepEqual(discoveries, [], 'Starter bonus appears before discovery and level-up');
  await React.act(async () => render());
  assert.equal(starterRewards.length, 1, 'Starter presentation is not repeated on rerender');
  await React.act(async () => starterRewards[0].complete());
  assert.deepEqual(discoveries.map(item => item.id), ['first']);
  assert.deepEqual(acks, [], 'Keep the receipt until the original reward animation completes');
  await React.act(async () => render());
  assert.equal(discoveries.length, 1, 'Renders cannot duplicate the discovery animation');
  await React.act(async () => discoveries[0].complete());
  assert.match(document.body.textContent, /LEVEL 3/);
  assert.match(document.body.textContent, /LEVEL UP!/);
  assert.match(document.body.textContent, /LEVEL 3!You're pawsome!/);
  const runningTimer = [...timers.keys()][0];
  snapshot = JSON.parse(JSON.stringify(snapshot));
  await React.act(async () => render());
  assert.equal([...timers.keys()][0], runningTimer, 'Identical Firebase receipts cannot restart a celebration');
  allowPresentation = false; await React.act(async () => render());
  assert.equal([...timers.keys()][0], runningTimer, 'New answer feedback cannot restart an admitted celebration');
  allowPresentation = true; await React.act(async () => render());
  allowDiscovery = false; await React.act(async () => render());
  assert.equal([...timers.keys()][0], runningTimer, 'Answer transitions do not restart the level-up timer');
  assert.match(document.body.textContent, /LEVEL 3/);
  allowDiscovery = true; await React.act(async () => render());
  assert.equal(document.querySelector('[data-pointer]').getAttribute('data-pointer'), 'none');
  assert.deepEqual(tierPresentations, [], 'Tier cannot interrupt the level-up bubble');
  await advance(); assert.equal(document.body.textContent, '');
  assert.deepEqual(tierPresentations, ['first'], 'Tier starts immediately after the level-up');
  assert.deepEqual(acks, [], 'Keep later rewards queued during the tier celebration');
  await React.act(async () => render());
  assert.equal(tierPresentations.length, 1, 'No duplicate tier request on rerender');
  await React.act(async () => finishTier(true));
  assert.deepEqual(discoveries.map(item => item.id), ['first', 'second'], 'Coat reward follows breed reward and its level-ups');
  assert.deepEqual(acks, ['first']);
  enabled = false; await React.act(async () => render());
  assert.equal(document.body.textContent, ''); assert.equal(timers.size, 0, 'Hidden feedback is not acknowledged or timed out');
  enabled = true; await React.act(async () => render());
  assert.equal(discoveries.length, 2, 'Resuming does not replay the current coat reward');
  await React.act(async () => discoveries[1].complete());
  assert.deepEqual(acks, ['first', 'second']);
  assert.equal(document.body.textContent, '');
  assert.deepEqual(sounds, ['level']);
  assert.equal(mascotBounces, 1, 'One mascot bounce for the final level; question rerenders never replay it');
  snapshot = { receipts: [{ operation: { id: 'promotion', answer: {} }, reward: {
    didLevelUp: true, previousLevel: 33, level: 40,
    rankUps: [{ name: 'Senior Snoopervisor', minLevel: 34 }, { name: 'Canine Connoisseur', minLevel: 40 }],
  } }] };
  await React.act(async () => render());
  await advance();
  assert.equal(document.body.textContent, 'Senior Snoopervisor');
  assert.equal(timers.size, 0, 'Rank waits for Continue instead of auto-dismissing');
  assert.deepEqual(tierPresentations, ['first'], 'Tier unlocks wait for rank popups');
  await React.act(async () => render());
  enabled = false; await React.act(async () => render());
  enabled = true; await React.act(async () => render());
  assert.equal(sounds.filter(s => s === 'rank').length, 1, 'Rerenders and foreground resume do not replay rank audio');
  await React.act(async () => document.querySelector('button').click());
  assert.equal(document.body.textContent, 'Canine Connoisseur');
  assert.equal(sounds.filter(s => s === 'rank').length, 2);
  assert(!acks.includes('promotion'), 'Receipt stays pending until all promotions are dismissed');
  await React.act(async () => document.querySelector('button').click());
  assert.deepEqual(tierPresentations, ['first', 'promotion']);
  await React.act(async () => finishTier(true));
  assert.equal(acks.filter(id => id === 'promotion').length, 1);
  await React.act(async () => root.unmount());
  console.log('PASS: ordered discovery callbacks, level-only mascot bubbles, no duplicate presentations, hidden queue retention and acknowledgement after rewards.');
})().catch(error => { console.error(error); process.exitCode = 1; });
