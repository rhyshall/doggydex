const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
(async () => {
  const source = fs.readFileSync('lib/trainer-path-store.js', 'utf8');
  const cacheCode = source.slice(source.indexOf('const catalogRequests'), source.indexOf('async function fetchTrainerPathCatalog')).replace('export function', 'function');
  let requests = 0, time = 0, request = deferred();
  const auth = { currentUser: { uid: 'player' } };
  const context = vm.createContext({ auth, Date: { now: () => time }, fetchTrainerPathCatalog: () => { requests++; return request.promise; } });
  vm.runInContext(cacheCode, context);
  const warm = context.loadTrainerPathCatalog();
  assert.equal(context.loadTrainerPathCatalog(), warm, 'Concurrent loads share one request');
  request.resolve({ dog: {} }); await warm;
  assert.equal(context.loadTrainerPathCatalog(), warm, 'Completed prefetch survives navigation');
  assert.equal(requests, 1);
  time = 60001; request = deferred(); const refresh = context.loadTrainerPathCatalog();
  assert.equal(requests, 2, 'Catalog freshness remains bounded'); request.reject(Error('offline')); await assert.rejects(refresh);
  request = deferred(); const retry = context.loadTrainerPathCatalog(); assert.equal(requests, 3); request.resolve({}); await retry;
  auth.currentUser = { uid: 'other' }; await context.loadTrainerPathCatalog(); assert.equal(requests, 4, 'Account scopes remain separate');

  const screen = fs.readFileSync('components/opening-discovery-screen.jsx', 'utf8');
  const loadCode = screen.slice(screen.indexOf('    const load = async () => {'), screen.indexOf('    load().catch(cause'));
  const catalog = deferred(), prepare = deferred(), started = [], result = {};
  const state = { revision: 0, stage: 'choose', selections: [] };
  const bindings = { modern: true, active: true, user: { uid: 'player' }, initialPathState: { current: null }, baseTiers: { breeds: {} },
    loadTrainerPathCatalog: () => { started.push('catalog'); return catalog.promise; },
    advanceTrainerPath: () => { started.push('prepare'); return prepare.promise; },
    setConfirmedProfile: profile => { result.profile = profile; }, setCatalog: value => { result.catalog = value; },
  };
  const loader = vm.runInNewContext(loadCode + '\nload;', bindings);
  const loading = loader(); assert.deepEqual(started, ['catalog', 'prepare'], 'Preparation starts without waiting for catalog');
  prepare.resolve({ trainerPathState: state }); catalog.resolve({ dog: { id: 'dog' } }); await loading;
  assert.equal(result.profile.profile.firstDiscoverySetup, state, 'Committed state displays without waiting for profile listener');
  assert(result.catalog.dog);
  started.length = 0; await loader(); assert.deepEqual(started, ['catalog'], 'Existing prepared state does not repeat the callable');
  bindings.active = false; delete result.catalog; await loader(); assert.equal(result.catalog, undefined, 'Unmounted screen ignores completion');
  console.log('PASS: retained catalog prefetch, coalesced requests, TTL, failure retry, account isolation, parallel preparation, immediate committed state, no duplicate prepare and unmount guard.');
})().catch(error => { console.error(error); process.exitCode = 1; });
