const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document; global.ShadowRoot = dom.window.ShadowRoot;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react'), rn = require('react-native-web'), { createRoot } = require('react-dom/client');
const rules = require('../lib/trainer-path-rules');
const phase = process.argv[2] || 'future';
function load(file, bindings) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: { ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); } } })] });
  const ctx = vm.createContext({ React, ...React, ...rn, setTimeout, clearTimeout, ...bindings }); vm.runInContext(code, ctx); return ctx;
}
const helpers = load('lib/future-discovery-flow.js', { ...rules, ...require('../lib/onboarding-class-cards') });
const { createQuizSyncQueue } = load('lib/quiz-sync-queue.js', {});
let profile = { username: 'Test', totalXP: 0 }, progress = {};
function advance(action) {
  const result = rules.transition(profile, progress, action, () => .2);
  if (result) { result.grants.forEach(id => { progress[id] = { discovered: true }; }); profile = { ...profile, ...result.patch }; }
  return profile;
}
function act(type, extra = {}) { return advance({ type, revision: profile.trainerPathState?.revision, ...extra }); }
act('prepare'); act('confirm', { breedId: rules.config.paths.companion.starters[0] }); act('continue');
if (phase === 'future') for (let n = 0; n < 3; n++) { act('pick', { slot: profile.trainerPathState.offer.breedIds.findIndex(id => !progress[id]) }); act('continue'); }
const initial = profile;
let resolveNetwork; const network = new Promise(resolve => { resolveNetwork = resolve; });
let writes = 0, sends = 0, sounds = 0, continues = 0, lastGrid;
const queue = createQuizSyncQueue({
  storage: { getItem: async () => null, setItem: async () => { writes++; } }, getUid: () => 'player',
  shouldPresent: () => false, compareOperations: (a, b) => a.actions[0].revision - b.actions[0].revision,
  send: async operation => { sends++; await network; return helpers.sendFuturePick(operation, async (_, action) => advance(action)); },
});
const { useFutureDiscovery } = load('hooks/use-future-discovery.js', { queue, ...helpers });
const catalog = Object.fromEntries(initial.trainerPathState.offer.breedIds.map(id => [id, { name: rules.config.breeds[id].name, coats: [{ filename: id + '.jpg' }] }]));
const { OnboardingClassCards } = load('components/onboarding-class-cards.jsx', {
  breedTier: rules.breedTier,
  useFutureDiscovery, ThemedText: rn.Text, Image: { loadAsync: async () => ({}) }, getLocalImgAsset: x => x,
  playTouchSound: () => { sounds++; },
  TrainerCardGrid: props => { lastGrid = props; return React.createElement('div', {}, ...props.ids.map((id, slot) => React.createElement('button', { key: slot, 'data-slot': slot, disabled: props.disabled || props.selectedIds.includes(id), onClick: () => props.onChoose(slot) }, props.selectedIds.includes(id) ? catalog[id].name : '?'))); },
  CompletedDiscoveryCards: props => React.createElement('div', { id: 'completed-cards' }, ...props.ids.map(id => React.createElement('span', { key: id }, catalog[id].name))),
  DiscoveryPopup: props => {
    if (!props.visible) return null;
    const breedId = Object.keys(catalog).find(id => catalog[id] === props.breed);
    assert.equal(props.originalTier, phase === 'future' ? rules.breedTier(initial.selectedTrainerPath, breedId) : null);
    return React.createElement('div', { role: 'dialog', 'data-breed': props.breed.name }, React.createElement('button', { id: 'dismiss-discovery', onClick: props.onContinue }, 'Continue'));
  },
  DiscoveryCompletion: props => React.createElement('button', { id: 'completion', disabled: props.busy, onClick: props.onContinue }, 'Continue'),
});
const root = createRoot(document.getElementById('root'));
(async () => {
  await React.act(async () => root.render(React.createElement(OnboardingClassCards, { uid: 'player', profile: initial, catalog,
    onContinue: async revision => { continues++; assert.equal(revision, profile.trainerPathState.revision); } })));
  assert.equal(document.querySelectorAll('[data-slot]').length, phase === 'future' ? 9 : initial.trainerPathState.offer.breedIds.length);
  const buttons = [...document.querySelectorAll('[data-slot]')];
  await React.act(async () => { buttons[0].click(); buttons[0].click(); buttons[1].click(); buttons[2].click(); buttons[3].click(); });
  assert.equal(lastGrid.selectedIds.length, 3, 'Three rapid picks before any flip or network response');
  assert.equal(sounds, 3, 'Only accepted picks play sound'); assert.equal(sends, 1, 'Only queue head sent');
  assert(writes >= 3, 'All three picks reach disk');
  assert.equal(document.querySelector('#completion'), null, 'No celebration before final reveal');
  const ids = [...lastGrid.selectedIds];
  await React.act(async () => { lastGrid.onRevealComplete(ids[0]); lastGrid.onRevealComplete(ids[1]); });
  assert.equal(document.querySelector('#completion'), null);
  await React.act(async () => lastGrid.onRevealComplete(ids[2]));
  assert.equal(document.querySelector('#completion'), null, 'Each discovery is celebrated before round completion');
  for (const id of ids) {
    if (phase === 'tier1') assert.equal(document.querySelector('#completed-cards'), null, 'Three-breed summary waits until every discovery popup is dismissed');
    assert.equal(document.querySelector('[role="dialog"]').getAttribute('data-breed'), catalog[id].name, 'Rapid selections are celebrated in selection order');
    const dismiss = document.querySelector('#dismiss-discovery');
    assert.equal(dismiss.disabled, false, 'Popup dismissal never waits for network persistence');
    await React.act(async () => { dismiss.click(); dismiss.click(); });
  }
  assert.equal(document.querySelector('[role="dialog"]'), null);
  if (phase === 'tier1') assert(document.querySelector('#completed-cards'), 'Round 1 retains its chosen-breed completion strip');
  await React.act(async () => ids.forEach(id => lastGrid.onRevealComplete(id)));
  assert.equal(document.querySelector('[role="dialog"]'), null, 'Duplicate flip callbacks cannot replay dismissed celebrations');
  assert.equal(document.querySelector('#completion').disabled, true, 'Finish still waits for server acknowledgement');
  for (const id of ids) assert.equal(document.body.textContent.split(catalog[id].name).length - 1, 1, 'Name only appears on its own card');
  await React.act(async () => { resolveNetwork(); for (let n = 0; n < 250; n++) await Promise.resolve(); });
  assert.equal(document.querySelector('#completion').disabled, false);
  await React.act(async () => { document.querySelector('#completion').click(); document.querySelector('#completion').click(); });
  assert.equal(continues, 1, 'Completion is single flight');
  const renders = [0, 0, 0];
  const { DiscoveryCards } = load('components/discovery-cards.jsx', {
    memo: component => React.memo(props => { renders[props.slot]++; return component(props); }),
    ThemedText: rn.Text, MaterialIcons: () => null, useReducedMotion: () => true,
    Image: () => null, getLocalImgAsset: x => x,
  });
  const breeds = Object.values(catalog).slice(0, 3);
  const renderCards = selectedSlots => React.act(async () => root.render(React.createElement(DiscoveryCards, {
    breeds, squarePhoto: true, selectedSlots, revealedSlots: selectedSlots, onChoose: () => {}, onRevealComplete: () => {},
  })));
  await renderCards([]); const beforeRenders = [...renders];
  await renderCards([0]);
  assert(renders[0] > beforeRenders[0]);
  assert.equal(renders[1], beforeRenders[1], 'Unchanged card 1 does not rerender');
  assert.equal(renders[2], beforeRenders[2], 'Unchanged card 2 does not rerender');
  console.log('Measured React render activity: 0 rerenders for either unchanged card when its neighbour is revealed (RN-web harness).');
  await React.act(async () => root.unmount()); dom.window.close();
  console.log('PASS: mounted hook/UI accepts three taps before flips/network, duplicate/fourth tap rejection, durable saves, ordered per-breed popups, immediate dismissal, no repeated celebrations, final-animation and server-confirmation barriers, single completion.');
})().catch(error => { console.error(error); process.exitCode = 1; root.unmount(); dom.window.close(); });
