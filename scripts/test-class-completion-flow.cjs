const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window; global.document = dom.window.document; global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const { createLegendaryCelebrationQueue } = require('../lib/legendary-celebration-queue');
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/trainer-path-provider.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
let profile = { selectedTrainerPath: 'companion', totalXP: 0, trainerPathState: {
  version: 3, revision: 1, progressionRevision: 1, stage: 'complete', pending: null,
  processedTiers: [1], pendingClassCompletions: ['companion'], legendaryAvailableBreedIds: ['legend'],
} };
let flow;
const sync = { ready: true, pending: [], receipts: [] };
const block = ({ children }) => React.createElement('div', null, children);
const actions = [];
const context = vm.createContext({ React, ...React,
  View: block, ScrollView: block, Modal: block, Pressable: block, ActivityIndicator: block, ThemedText: block,
  usePathname: () => '/quiz', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
  useTrainerProfile: () => ({ user: { uid: 'player' }, profile }), useQuizSync: () => sync,
  prepareQuizCatalog: async () => [], loadTrainerPathConfiguration: async () => {},
  config: { progressionRevision: 1, paths: { companion: { tiers: [] } }, legendaryTier: { slots: [{ class: 'companion', breedId: 'legend' }] }, breeds: { legend: { name: 'Legend', class: 'companion' } } },
  eligibleTier: () => 1, levelForXP: () => 1, createLegendaryCelebrationQueue,
  bundledCatalog: { breeds: [] }, DoggyDexTheme: { colors: {} }, SplashTransition: () => null,
  ClassCompletionCelebration: ({ trainerClass, onContinue, busy }) => React.createElement('button', { onClick: onContinue, disabled: busy }, trainerClass + ' complete'),
  advanceTrainerPath: async (uid, action) => {
    assert.equal(uid, 'player'); actions.push(action.type);
    if (action.type === 'ack-class-completion') profile = { ...profile, trainerPathState: {
      ...profile.trainerPathState, revision: profile.trainerPathState.revision + 1,
      pendingClassCompletions: profile.trainerPathState.pendingClassCompletions.filter(c => c !== action.trainerClass && action.trainerClass !== 'all'),
    } };
    return profile;
  },
});
vm.runInContext(code, context);
const useFlow = vm.runInContext('useTrainerPathFlow', context);
const Observer = () => { flow = useFlow(); return null; };
const root = createRoot(document.getElementById('root'));
const render = () => root.render(React.createElement(context.TrainerPathProvider, null, React.createElement(Observer)));
(async () => {
  await React.act(async () => render());
  assert.equal(document.querySelector('button'), null, 'Profile arrival must not interrupt answer feedback');
  let settled = false, promise;
  await React.act(async () => { promise = flow.flush().then(result => { settled = result; }); });
  assert.equal(document.querySelector('button').textContent, 'companion complete');
  assert(flow.blocked && flow.presenting, 'Class celebration pauses the quiz');
  assert.equal(settled, false, 'Quiz waits for acknowledgement');
  await React.act(async () => document.querySelector('button').click());
  await promise;
  assert.equal(settled, true);
  assert.equal(document.querySelector('button'), null);
  assert.equal(flow.blocked, false);
  assert.equal(actions.filter(a => a === 'ack-class-completion').length, 1);
  await React.act(async () => { promise = flow.flush(); });
  assert.equal(await promise, true);
  assert.equal(document.querySelector('button'), null, 'Acknowledged class does not replay');
  profile = { ...profile, trainerPathState: { ...profile.trainerPathState,
    revision: profile.trainerPathState.revision + 1, pendingClassCompletions: ['adventurer', 'all'],
    legendaryAvailableBreedIds: ['legend', 'final-class-legend', 'shared-legend'],
  } };
  await React.act(async () => render());
  await React.act(async () => { promise = flow.flush(); });
  assert.equal(document.querySelector('button').textContent, 'all complete', 'Overall milestone takes priority over a simultaneous final-class popup');
  await React.act(async () => document.querySelector('button').click());
  assert.equal(await promise, true);
  assert.equal(document.querySelector('button'), null, 'No redundant class popup follows');
  assert.deepEqual(profile.trainerPathState.legendaryAvailableBreedIds, ['legend', 'final-class-legend', 'shared-legend']);
  await React.act(async () => { promise = flow.flush(); });
  assert.equal(await promise, true);
  assert.equal(document.querySelector('button'), null, 'Overall milestone does not replay');
  await React.act(async () => root.unmount());
  console.log('PASS: real provider delays class milestone until quiz feedback, blocks play, persists acknowledgement, resumes and does not replay');
})().catch(error => { console.error(error); process.exitCode = 1; });
