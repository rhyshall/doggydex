const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function run() {
  let now = 0, nextId = 0;
  const timers = new Map();
  const context = vm.createContext({
    Date: { now: () => now },
    setTimeout: fn => { timers.set(++nextId, fn); return nextId; },
    clearTimeout: id => timers.delete(id),
  });
  vm.runInContext(fs.readFileSync('lib/quiz-answer-sequence.js', 'utf8').replace(/export /g, ''), context);
  const owner = context.createQuizAnswerSequence();
  let sequence = owner.begin();
  assert.equal(await sequence.settleFeedback(Promise.resolve()), true);
  assert.equal(timers.size, 0, 'Normal feedback clears its fallback timer');
  const stalled = sequence.settleFeedback(new Promise(() => {}));
  [...timers.values()].forEach(fn => fn());
  assert.equal(await stalled, true, 'Missing native callback cannot hold the answer forever');
  assert.equal(sequence.advance(), true);
  assert.equal(sequence.advance(), false, 'Recovery never advances twice');
  sequence = owner.begin();
  const cancelled = sequence.settleFeedback(new Promise(() => {}));
  owner.cancel();
  assert.equal(await cancelled, false);
  assert.equal(timers.size, 0, 'Navigation cancels feedback immediately');

  let reads = 0, resolve, reject;
  Object.assign(context, {
    db: {}, collection: (_, name) => name,
    getDocsFromServer: () => { reads++; return new Promise((yes, no) => { resolve = yes; reject = no; }); },
  });
  vm.runInContext(fs.readFileSync('lib/catalog-snapshots.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), context);
  const first = context.loadCatalogSnapshot('coats');
  now = 61000;
  assert.equal(context.loadCatalogSnapshot('coats'), first, 'Slow in-flight reads remain shared');
  resolve({ docs: [] });
  await first;
  now += 59000;
  assert.equal(context.loadCatalogSnapshot('coats'), first, 'Freshness starts when the download finishes');
  now += 1001;
  const refreshed = context.loadCatalogSnapshot('coats');
  assert.equal(reads, 2);
  reject(Error('offline'));
  await assert.rejects(refreshed);
  const retry = context.loadCatalogSnapshot('coats');
  assert.equal(reads, 3, 'Failed requests remain retryable');
  resolve({ docs: [] });
  await retry;
  console.log('PASS: missing animation callback recovery, cancellation, single advancement, slow catalog sharing, expiry and retry.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
