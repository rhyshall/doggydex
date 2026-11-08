const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const babel = require('@babel/core');
const rules = require('../lib/trainer-path-rules');
const classRules = require('../lib/onboarding-class-cards');
function load(file, bindings) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false,
    plugins: [() => ({ visitor: { ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); } } })] });
  const ctx = vm.createContext({ ...bindings, setTimeout, clearTimeout, Date, Math }); vm.runInContext(code, ctx); return ctx;
}
const flow = load('lib/future-discovery-flow.js', { ...rules, ...classRules });
const { createQuizSyncQueue } = load('lib/quiz-sync-queue.js', {});
const settle = async () => { for (let i = 0; i < 150; i++) await Promise.resolve(); };
const clone = value => JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function initial(path, phase = 'future') {
  let profile = { username: 'Test', totalXP: 0, onboarding: { firstDiscoveryVersion: 3 } }, progress = {};
  const apply = (type, more = {}) => {
    const result = rules.transition(profile, progress, { type, revision: profile.trainerPathState?.revision, ...more }, () => .35);
    result.grants.forEach(id => { progress[id] = { discovered: true }; }); profile = { ...profile, ...result.patch };
  };
  apply('prepare'); apply('confirm', { breedId: rules.config.paths[path].starters[0] }); apply('continue');
  if (phase === 'future') for (let n = 0; n < 3; n++) { apply('pick', { slot: profile.trainerPathState.offer.breedIds.findIndex(id => !progress[id]) }); apply('continue'); }
  return { profile, progress };
}
(async () => {
  for (const path of Object.keys(rules.config.paths)) {
    const start = initial(path, 'tier1'); let server = clone(start.profile), progress = clone(start.progress);
    let view = flow.futureView(start.profile); const ops = [];
    assert.equal(view.ids.length, start.profile.trainerPathState.offer.breedIds.length, 'Round 1 retains its complete card pool');
    for (let n = 0; n < 3; n++) {
      const op = flow.createFuturePick('player', view, view.ids.findIndex(id => !view.selectedIds.includes(id)));
      assert(op); ops.push(op); view = op.view;
    }
    assert.equal(view.selectedIds.length, 3, 'Round 1 reveals all picks before any server response');
    assert.equal(server.trainerPathState.selections.filter(s => s.phase === 'tier1').length, 0);
    const advance = async (_, action) => {
      const result = rules.transition(server, progress, action, () => .35);
      if (result) { result.grants.forEach(id => { assert(!progress[id]); progress[id] = { discovered: true }; }); server = { ...server, ...result.patch }; }
      return clone(server);
    };
    for (const op of ops) { await flow.sendFuturePick(op, advance); await flow.sendFuturePick(op, advance); }
    assert.deepEqual(server.trainerPathState.selections.filter(s => s.phase === 'tier1').map(s => s.breedId), clone(view.selectedIds));
    assert.equal(server.trainerPathState.phase, 'tier1', 'Third reveal cannot prematurely change rounds');
    const final = await advance('player', { type: 'continue', revision: server.trainerPathState.revision });
    assert.equal(final.trainerPathState.phase, 'future');
    assert.equal(flow.futureView(final, ops).selectedIds.length, 0, 'Round 1 receipts cannot leak into Round 2');
  }
  // Regression: the old sender reported another device and retried forever
  // when its precomputed revision was stale, even though the card was available.
  for (const phase of ['tier1', 'future']) {
    const start = initial('companion', phase);
    let server = clone(start.profile), progress = clone(start.progress), grantCount = 0;
    const firstView = flow.futureView(start.profile);
    const op = flow.createFuturePick('player', firstView, 0);
    server.trainerPathState.revision += 5;
    const advance = async (_, action) => {
      const result = rules.transition(server, progress, action, () => .35);
      if (result) { result.grants.forEach(id => { progress[id] = { discovered: true }; grantCount++; }); server = { ...server, ...result.patch }; }
      return clone(server);
    };
    const receipt = await flow.sendFuturePick(op, advance);
    assert(receipt.view.selectedIds.includes(op.breedId), 'Stale revision rebases by intended breed identity');
    await flow.sendFuturePick(op, advance);
    assert.equal(grantCount, 1, 'Recovery and repeated replay grant the pick exactly once');
    const op2 = flow.createFuturePick('player', op.view, op.view.ids.findIndex(id => !op.view.selectedIds.includes(id)));
    assert.equal(flow.futureView(start.profile, [{ ...op, view: receipt.view }, op2]).selectedIds.length, 2,
      'A recovered receipt cannot hide later pending selections when server revision jumps');
  }
  // Already committed replacement: adopt the saved breed instead of granting a
  // second one or treating every subsequent retry as a cross-device conflict.
  {
    const start = initial('companion'); const view = flow.futureView(start.profile);
    const op = flow.createFuturePick('player', view, 0);
    const replacement = view.ids[1];
    const result = rules.transition(start.profile, start.progress, { type: 'pick', revision: start.profile.trainerPathState.revision, slot: start.profile.trainerPathState.offer.breedIds.indexOf(replacement) });
    let server = { ...start.profile, ...result.patch };
    const progress = { ...start.progress, [replacement]: { discovered: true } }; let additionalGrants = 0;
    const receipt = await flow.sendFuturePick(op, async (_, action) => {
      const next = rules.transition(server, progress, action);
      if (next) { additionalGrants += next.grants.length; server = { ...server, ...next.patch }; }
      return clone(server);
    });
    assert.deepEqual(clone(receipt.view.selectedIds), [replacement]);
    assert.equal(additionalGrants, 0, 'The server-confirmed discovery is retained, never awarded again');
  }
  const timings = [];
  for (const path of Object.keys(rules.config.paths)) {
    const start = initial(path); let server = clone(start.profile), progress = clone(start.progress), grants = [];
    let view = flow.futureView(start.profile), operations = [];
    const begin = performance.now();
    for (let n = 0; n < 3; n++) {
      const slot = view.ids.findIndex(id => !view.selectedIds.includes(id) && ![2, 3].includes(rules.breedTier(path, id)));
      const op = flow.createFuturePick('player', view, slot < 0 ? view.ids.findIndex(id => !view.selectedIds.includes(id)) : slot, () => .5);
      assert(op); operations.push(op); view = op.view;
      assert.equal(flow.createFuturePick('player', view, view.ids.indexOf(op.breedId)), null, 'Duplicate taps are inert');
    }
    timings.push(performance.now() - begin);
    assert.equal(new Set(view.selectedIds).size, 3);
    assert(view.selectedIds.some(id => [2, 3].includes(rules.breedTier(path, id))), 'Early-tier guarantee retained');
    assert.equal(flow.createFuturePick('player', view, 8), null, 'Fourth tap is inert');
    const disk = new Map(); let network = deferred(), calls = 0;
    const advance = async (uid, action) => {
      calls++; await network.promise;
      const result = rules.transition(server, progress, action);
      if (result) {
        for (const id of result.grants) { assert(!progress[id]); progress[id] = { discovered: true }; grants.push(id); }
        server = { ...server, ...result.patch };
      }
      return clone(server);
    };
    const options = { storage: { getItem: async key => disk.get(key) || null, setItem: async (key, data) => { disk.set(key, data); } },
      getUid: () => 'player', send: op => flow.sendFuturePick(op, advance), shouldPresent: () => false,
      storagePrefix: 'future-test', compareOperations: (a, b) => a.actions[0].revision - b.actions[0].revision,
      setTimer: () => 1, clearTimer() {} };
    const queue = createQuizSyncQueue(options);
    await Promise.all(operations.map(op => queue.enqueue(op))); await settle();
    assert.equal(queue.snapshot('player').pending.length, 3, 'All three picks durable before any server acknowledgement');
    assert.equal(calls, 1, 'Only FIFO head reaches slow network');
    assert.deepEqual(clone(flow.futureView(start.profile, queue.snapshot('player').pending).selectedIds), clone(view.selectedIds));
    // Server commits a pick, then the process loses its response.
    const first = rules.transition(server, progress, operations[0].actions[0]);
    first.grants.forEach(id => { progress[id] = { discovered: true }; grants.push(id); }); server = { ...server, ...first.patch };
    const restored = createQuizSyncQueue(options); await restored.restore('player');
    network.resolve(); restored.wake('player'); await settle();
    assert.equal(restored.snapshot('player').pending.length, 0);
    assert.equal(grants.length, 3, 'Crash replay and concurrent workers cannot duplicate grants');
    assert.deepEqual(server.trainerPathState.selections.filter(s => s.phase === 'future').map(s => s.breedId), clone(view.selectedIds));
    assert.equal(server.trainerPathState.stage, 'reveal', 'Completion never runs automatically before final animation');
    const finish = rules.transition(server, progress, { type: 'continue', revision: server.trainerPathState.revision });
    assert.equal(finish.patch.trainerPathState.stage, 'summary');
  }
  const { profile } = initial('companion'); let view = flow.futureView(profile), ops = [];
  for (let n = 0; n < 3; n++) { const op = flow.createFuturePick('player', view, view.ids.findIndex(id => !view.selectedIds.includes(id))); ops.push(op); view = op.view; }
  let failFirst = true; const sent = [], disk = new Map();
  const queue = createQuizSyncQueue({
    storage: { getItem: async () => null, setItem: async (key, data) => { if (failFirst) { failFirst = false; throw Error('disk full'); } disk.set(key, data); } },
    getUid: () => 'player', send: async op => { sent.push(op.id); return {}; }, shouldPresent: () => false,
    compareOperations: (a, b) => a.actions[0].revision - b.actions[0].revision, setTimer: () => 1, clearTimer() {},
  });
  await Promise.allSettled(ops.map(op => queue.enqueue(op))); await settle();
  assert.equal(sent.length, 0, 'A failed earlier local append cannot be overtaken');
  await queue.flushPersistence('player'); queue.wake('player'); await settle();
  assert.deepEqual(sent, ops.map(op => op.id), 'Retry restores original order');
  console.log('PASS: all trainer paths, rapid/duplicate taps, early-tier guarantee, durable offline previews, restart after ambiguous commit, ordered local-failure recovery, final completion barrier.');
  console.log('Local projection of all three picks (ms): ' + timings.map(n => n.toFixed(2)).join(', ') + '. Synthetic Node timing; not device tap-to-paint latency.');
})().catch(error => { console.error(error); process.exitCode = 1; });
