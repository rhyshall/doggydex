const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window; global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const h = React.createElement;
let profile = { selectedTrainerPath: 'companion', totalXP: 510, trainerPathState: { stage: 'complete', revision: 1, processedTiers: [1, 2], pending: { id: 'tier-2', phase: 'tier', tier: 2, breedIds: [], grantedIds: [] } } };
let pathname = '/quiz', flow, syncCount = 0, ackCount = 0;
let resolveCatalog, resolveSync, holdSync = false, failAck = true; const ackActions = [];
const block = ({ children }) => h('div', null, children);
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/trainer-path-provider.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(path) { path.remove(); }, ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })],
});
const user = { uid: 'player' };
const context = vm.createContext({
  React, ...React, ...require('../lib/not-here-unlock-order'), useSafeAreaInsets: () => ({ top: 24, bottom: 16 }),
  useTrainerProfile: () => ({ user, profile }), usePathname: () => pathname,
  useQuizSync: () => ({ ready: true, pending: [], receipts: [] }),
  prepareQuizCatalog: async () => [], loadTrainerPathConfiguration: async () => {}, loadTrainerPathCatalog: () => new Promise(resolve => { resolveCatalog = resolve; }),
  advanceTrainerPath: async (_, action) => {
    if (holdSync && action.type === 'sync') await new Promise(resolve => { resolveSync = resolve; });
    if (action.type === 'sync') syncCount++;
    else { assert.equal(action.type, 'ack-tier'); ackActions.push(action); if (failAck) { failAck = false; throw Error('Save timed out. Retry'); } ackCount++; profile = { ...profile, trainerPathState: { ...profile.trainerPathState, revision: 2, pending: null } }; }
    return profile;
  },
  config: { paths: { companion: { tiers: [] } }, legendaryTier: { slots: [] }, breeds: {} },
  eligibleTier: () => 2, levelForXP: () => 3, bundledCatalog: { breeds: [] },
  createLegendaryCelebrationQueue: () => ({ reset() {}, enqueue: async () => true }),
  getLocalImgAsset: x => x, DoggyDexTheme: { colors: { primary: 'orange' } },
  // iOS keeps children alive between visible=false and native onDismiss.
  Modal: function RetainedModal({ visible, children }) {
    const wasVisible = React.useRef(false);
    if (visible) wasVisible.current = true;
    return visible || wasVisible.current ? h('section', { 'data-modal': true }, children) : null;
  },
  View: block, ScrollView: block, ActivityIndicator: () => h('span', null, 'Loading'), ThemedText: block,
  SplashTransition: () => h('span', null, 'Loading DoggyDex'),
  Pressable: ({ children, onPress, disabled }) => h('button', { onClick: onPress, disabled }, children),
  TrainerTierUnlockCard: () => h('div', { 'data-tier': true }, 'Tier 2 unlocked'),
  MysteryFriends: block, TrainerPathGraduation: block, LegendaryDiscoveryCelebration: block,
});
vm.runInContext(code, context);
function Probe() { flow = vm.runInContext('useTrainerPathFlow()', context); return null; }
const root = createRoot(document.getElementById('root'));
const render = () => root.render(h(context.TrainerPathProvider, null, h(Probe)));
(async () => {
  await React.act(async () => { render(); });
  assert.equal(flow.blocked, false, 'An answer snapshot must not interrupt correct feedback');
  assert.equal(document.querySelector('section'), null);
  let done = false, completion;
  await React.act(async () => { completion = flow.flush().then(value => { done = value; }); });
  assert.equal(flow.blocked, true, 'Catalog loading must still pause the quiz');
  assert(document.querySelector('[data-tier]'), 'Tier celebration must not wait for catalog photos');
  assert.equal(resolveCatalog, undefined, 'Tier celebrations do not fetch the photo catalog');
  assert.equal(flow.blocked, true); assert(document.querySelector('[data-tier]'));
  assert.equal(done, false, 'Wait for Continue before resuming the quiz');
  await React.act(async () => { document.querySelector('button').click(); document.querySelector('button').click(); });
  assert.equal(ackActions.length, 1, 'Rapid presses submit only once');
  assert(document.body.textContent.includes('Retry'));
  assert(!document.body.textContent.includes('Saving'));
  assert.equal(done, false, 'Failure must keep the quiz paused');
  // A snapshot can move forward after an uncertain commit. Retry must keep the original revision.
  profile = { ...profile, trainerPathState: { ...profile.trainerPathState, revision: 2 } };
  await React.act(async () => { render(); });
  await React.act(async () => { [...document.querySelectorAll('button')].find(b => b.textContent === 'Retry').click(); });
  assert.deepEqual(ackActions[0], ackActions[1], 'Retry must not acknowledge a later reward');
  await completion;
  assert.equal(done, true); assert.equal(flow.blocked, false); assert.equal(ackCount, 1);
  assert.equal(document.querySelector('section'), null, 'Dismissal must unmount the card even when iOS retains hidden modals');
  let ordinary;
  await React.act(async () => { ordinary = flow.flush(); });
  await ordinary;
  const confirmed = flow.getProfile('player');
  assert.equal(confirmed, profile, 'Quiz can reuse the confirmed server profile');
  assert.equal(flow.getProfile('another-player'), null, 'Confirmed profile cannot cross accounts');
  profile = { ...profile, totalXP: 0 };
  await React.act(async () => { render(); });
  assert.equal(flow.getProfile('player'), confirmed, 'A lagging live snapshot cannot replace the confirmed sync result');
  profile = confirmed;
  assert.equal(document.querySelector('section'), null, 'An ordinary answer must not flash a syncing modal');
  assert.equal(syncCount, 2); assert.equal(ackCount, 1);
  pathname = '/';
  await React.act(async () => { render(); });
  await React.act(async () => root.unmount());
  // A fresh signed-in home mount starts reconciliation with no pending reward.
  holdSync = true;
  const homeRoot = createRoot(document.getElementById('root'));
  await React.act(async () => { homeRoot.render(h(context.TrainerPathProvider, null, h(Probe))); });
  assert.equal(flow.blocked, true, 'Keep the progression lock during home reconciliation');
  assert.equal(document.querySelector('section'), null, 'Home sync must not display a spinner-only reward card');
  await React.act(async () => { resolveSync(); });
  assert.equal(flow.blocked, false);
  assert.equal(document.querySelector('section'), null);
  await React.act(async () => homeRoot.unmount());
  console.log('Trainer reward gate: deferred catalog, reward acknowledgement, retained iOS dismissal, ordinary answers, and home reconciliation passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
