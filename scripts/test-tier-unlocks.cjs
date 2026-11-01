const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { getTierUnlocks } = require('../lib/progression-rules');
const catalog = require('../data/breed-progress-ranks.json');
const levels = [...new Set(Object.values(catalog))].sort((a, b) => a - b);
assert.deepEqual(getTierUnlocks(1, 1, catalog), []);
assert.deepEqual(getTierUnlocks(4, 5, catalog), []);
for (let index = 1; index < levels.length; index++) {
  const level = levels[index];
  const [tier] = getTierUnlocks(level - 1, level, catalog);
  assert.equal(tier.tierNumber, index + 1);
  assert.equal(tier.total, Object.values(catalog).filter((rank) => rank === level).length);
  assert(tier.breedIds.every((id) => catalog[id] === level));
  assert.deepEqual(getTierUnlocks(level, level, catalog), []);
}
assert.equal(getTierUnlocks(1, levels.at(-1), catalog).length, levels.length - 1);

// Exercise the actual queue hook with synchronous hook stubs: no auto-dismiss,
// every unlocked tier needs Continue, and leaving resolves without resuming quiz.
const source = fs.readFileSync('hooks/use-tier-unlock-celebrations.js', 'utf8');
const code = babel.transformSync(source, { configFile: false, babelrc: false, plugins: [() => ({ visitor: {
  ImportDeclaration(path) { path.remove(); },
  ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
} })] }).code;
let current;
const cleanups = [];
const context = vm.createContext({
  useState: () => [null, (value) => { current = value; }],
  useRef: (value) => ({ current: value }),
  useCallback: (fn) => fn,
  useEffect: (fn) => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup); },
});
vm.runInContext(code, context);
(async () => {
  const hook = context.useTierUnlockCelebrations('player', true);
  let resumed = false;
  const reward = { level: 8, tierUnlocks: getTierUnlocks(1, 8, catalog) };
  const completion = hook.show(reward).then((result) => { resumed = result; });
  assert.equal(current.tierNumber, 2);
  await Promise.resolve();
  assert.equal(resumed, false);
  hook.advance();
  assert.equal(current.tierNumber, 3);
  assert.equal(resumed, false);
  hook.advance();
  await completion;
  assert.equal(resumed, true);
  assert.equal(current, null);
  const appended = hook.show({ level: 8, tierUnlocks: [reward.tierUnlocks[0]] });
  const sameQueue = hook.show(reward);
  assert.equal(appended, sameQueue);
  hook.advance();
  assert.equal(current.tierNumber, 3, 'An overlapping caller appends new tiers instead of dropping them');
  hook.advance();
  assert.equal(await appended, true);
  assert.equal(current, null, 'The repeated first tier was deduplicated');
  const canceled = hook.show(reward);
  cleanups.forEach((cleanup) => cleanup());
  assert.equal(await canceled, false);
  assert.equal(await hook.show(reward), false);
  const visibilitySource = fs.readFileSync('hooks/use-tier-visibility.js', 'utf8');
  const visibilityCode = babel.transformSync(visibilitySource, { configFile: false, babelrc: false, plugins: [() => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })] }).code;
  const pendingTimers = new Map();
  const viewed = [];
  let timerId = 0;
  const visibilityContext = vm.createContext({
    useRef: (value) => ({ current: value }), useCallback: (fn) => fn,
    useEffect: (fn) => fn(),
    setTimeout: (fn) => { const id = ++timerId; pendingTimers.set(id, () => { pendingTimers.delete(id); fn(); }); return id; },
    clearTimeout: (id) => pendingTimers.delete(id),
    markTierViewed: async (uid, level) => { viewed.push([uid, level]); },
  });
  vm.runInContext(visibilityCode, visibilityContext);
  const tracking = visibilityContext.useTierVisibility({ uid: 'player', levels: [4, 8], enabled: true });
  tracking.onLayout({ nativeEvent: { layout: { height: 600 } } });
  tracking.onBreedLayout(4, { nativeEvent: { layout: { y: 800 } } });
  tracking.onBreedLayout(8, { nativeEvent: { layout: { y: 1400 } } });
  assert.equal(pendingTimers.size, 0, 'Offscreen tiers must stay NEW');
  const scroll = (y) => tracking.onScroll({ nativeEvent: { contentOffset: { y }, layoutMeasurement: { height: 600 } } });
  scroll(500);
  assert.equal(pendingTimers.size, 1);
  scroll(0);
  assert.equal(pendingTimers.size, 0, 'Scrolling past before viewing cancels acknowledgement');
  scroll(500);
  [...pendingTimers.values()].forEach((fn) => fn());
  await Promise.resolve();
  assert.deepEqual(viewed, [['player', 4]], 'Only the viewed tier is acknowledged');
  const alphabetical = visibilityContext.useTierVisibility({ uid: 'player', levels: [8], enabled: false });
  alphabetical.onLayout({ nativeEvent: { layout: { height: 1000 } } });
  alphabetical.onBreedLayout(8, { nativeEvent: { layout: { y: 100 } } });
  assert.equal(pendingTimers.size, 0, 'A-Z never clears Tier NEW markers');
  console.log('Tier boundaries/counts, multi-level jumps, no replay, Continue queue and navigation cancellation passed.');
  console.log('Tier visibility: offscreen, short scroll, viewed tier, and A-Z acknowledgement checks passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
