const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({ setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync('lib/quiz-sync-queue.js', 'utf8').replace('export function', 'function'), context);
const create = context.createQuizSyncQueue;
const settle = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const operation = (id, uid = 'a', kind = 'answer') => ({ id, uid, runId: 'run', kind, trainerSession: { id: 'original-server-session' }, answer: { breedId: 'beagle' } });

async function run() {
  const disk = new Map(), calls = [], timers = new Map();
  let uid = 'a', nextTimer = 0, failStorage = false;
  const storage = {
    getItem: async key => disk.get(key) || null,
    setItem: async (key, value) => { if (failStorage) throw Error('disk full'); disk.set(key, value); },
  };
  const requests = [];
  const transport = op => { calls.push(op.id); const request = deferred(); requests.push(request); return request.promise; };
  const options = { storage, getUid: () => uid, send: transport, random: () => 0,
    setTimer: (fn, delay) => { timers.set(++nextTimer, { fn, delay }); return nextTimer; }, clearTimer: id => timers.delete(id) };
  const queue = create(options);
  await Promise.all([queue.enqueue(operation('1')), queue.enqueue(operation('2')), queue.enqueue(operation('finish', 'a', 'finish'))]);
  await settle();
  assert.deepEqual(calls, ['1'], 'Only the head may be sent');
  assert.equal(JSON.parse(disk.values().next().value).pending.length, 3, 'All operations are durable before confirmation');
  await assert.rejects(queue.enqueue(operation('too-late')), /ended/);
  await assert.rejects(queue.enqueue(operation('wrong-too-late', 'a', 'attempt')), /ended/);
  requests[0].reject(Error('offline')); await settle();
  assert.equal(queue.snapshot('a').pending.length, 3);
  assert.equal([...timers.values()][0].delay, 1000);
  queue.wake('a'); await settle();
  assert.deepEqual(calls, ['1', '1'], 'A reconnect retries the same persistent ID');
  requests[1].resolve({ xpAwarded: 10, level: 1 }); await settle();
  assert.deepEqual(calls, ['1', '1', '2']);
  assert.equal(queue.snapshot('a').receipts.length, 1);
  requests[2].resolve({ xpAwarded: 25, isNewBreed: true }); await settle();
  assert.equal(calls.at(-1), 'finish', 'Results are sent only after every answer committed');
  requests[3].resolve({ eligible: true, highScore: 2 }); await settle();
  assert.equal(queue.snapshot('a').pending.length, 0);
  assert.deepEqual(Array.from(queue.snapshot('a').receipts, item => item.operation.id), ['1', '2', 'finish']);
  await queue.enqueue(operation('1')); await settle();
  assert.equal(calls.length, 4, 'Duplicate append never resends an acknowledged answer');

  // An unresolved network promise must release the worker after its deadline.
  const timeoutTimers = new Map(), logs = []; let timerId = 0, stalled = true;
  const timed = create({ storage, getUid: () => 'timeout',
    send: async () => { if (stalled) return new Promise(() => {}); return { xpAwarded: 10 }; },
    setTimer: (fn, delay) => { timeoutTimers.set(++timerId, { fn, delay }); return timerId; },
    clearTimer: id => timeoutTimers.delete(id), onDiagnostic: event => logs.push(event),
  });
  await timed.enqueue(operation('slow', 'timeout')); await settle();
  [...timeoutTimers.values()].find(timer => timer.delay === 30000).fn(); await settle();
  assert.match(timed.snapshot('timeout').error, /timed out/);
  assert.equal(timed.snapshot('timeout').pending.length, 1);
  assert.equal(logs[0].code, 'sync/deadline-exceeded');
  assert.equal(JSON.stringify(logs).includes('slow'), false);
  stalled = false; timed.wake(); await settle();
  assert.equal(timed.snapshot('timeout').pending.length, 0);
  assert.equal(timed.snapshot('timeout').error, null);

  // Simulate a process death after a server commit but before local acknowledgement.
  const crashDisk = new Map(); let failAck = false, awards = 0;
  const serverReceipts = new Map();
  const crashStorage = { getItem: async key => crashDisk.get(key) || null,
    setItem: async (key, value) => { if (failAck) throw Error('interrupted acknowledgement'); crashDisk.set(key, value); } };
  const idempotentServer = async op => {
    assert.equal(op.trainerSession.id, 'original-server-session');
    if (serverReceipts.has(op.id)) return { ...serverReceipts.get(op.id), duplicate: true };
    awards++; const result = { xpAwarded: 10 }; serverReceipts.set(op.id, result);
    failAck = true; return result;
  };
  const beforeCrash = create({ ...options, storage: crashStorage, send: idempotentServer });
  await beforeCrash.enqueue(operation('durable')); await settle();
  assert.equal(beforeCrash.snapshot('a').pending.length, 1);
  failAck = false;
  const restarted = create({ ...options, storage: crashStorage, send: idempotentServer });
  restarted.wake(); await settle();
  assert.equal(awards, 1, 'Ambiguous response replay awards exactly once');
  assert.equal(restarted.snapshot('a').pending.length, 0);
  assert.equal(restarted.snapshot('a').receipts.length, 1, 'Recovery publishes one confirmation');

  // Account switching never sends another user's queued work with new credentials.
  uid = 'a'; const isolationCalls = [], gate = deferred();
  const isolated = create({ ...options, storage: { getItem: async () => null, setItem: async () => {} },
    send: async op => { isolationCalls.push(op.uid + op.id); if (op.id === 'x') return gate.promise; return {}; } });
  await isolated.enqueue(operation('x')); await isolated.enqueue(operation('y')); await settle();
  uid = 'b'; await isolated.enqueue(operation('z', 'b')); await settle();
  gate.resolve({}); await settle();
  assert.deepEqual(isolationCalls, ['ax', 'bz']);
  assert.equal(isolated.snapshot('a').pending.length, 1);
  uid = 'a'; isolated.wake(); await settle();
  assert.deepEqual(isolationCalls, ['ax', 'bz', 'ay']);

  failStorage = true;
  await assert.rejects(queue.enqueue({ ...operation('disk-failure'), runId: 'new-run' }), /disk full/);
  assert.equal(queue.snapshot('a').pending.length, 0, 'Unstored progress is never silently reported durable');
  failStorage = false;
  await queue.acknowledge('a', '1');
  const restored = create(options); await restored.restore('a');
  assert.equal(restored.snapshot('a').receipts[0].presented, true, 'Presentation acknowledgements survive restart');
  console.log('PASS: durable FIFO, offline retry/backoff, finalization barrier, replay IDs, crash recovery, account isolation, local failure and presentation recovery.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
