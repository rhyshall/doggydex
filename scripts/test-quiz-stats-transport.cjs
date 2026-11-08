const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let transport, statsTransport;
const calls = [];
let statsFail = false;
const context = vm.createContext({
  AsyncStorage: {}, auth: { currentUser: { uid: 'player' } }, functions: {},
  createQuizSyncQueue: options => {
    if (options.storagePrefix) { statsTransport = options; return { enqueue: async operation => { calls.push({ name: 'durable-stats', value: operation }); } }; }
    transport = options; return {};
  },
  httpsCallable: (_, name) => async value => {
    calls.push({ name, value });
    if (statsFail) throw Error('offline');
    return { data: { duplicate: true } };
  },
  recordCorrectAnswer: async value => { calls.push({ name: 'score', value }); return { xpAwarded: 10 }; },
  awardDailyQuizCompletion: async () => ({}),
});
vm.runInContext(fs.readFileSync('lib/quiz-sync-store.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), context);
(async () => {
  const operation = { uid: 'player', id: 'answer-1', runId: 'run-1', kind: 'answer', trackStats: true, trainerSession: { id: 'server-run' }, answer: {} };
  statsFail = true;
  await transport.send(operation);
  assert.deepEqual(calls.map(call => call.name), ['score', 'durable-stats']);
  assert.equal(calls[1].value.id, operation.id);
  await assert.rejects(statsTransport.send(operation), /offline/);
  calls.length = 0;
  const reward = await transport.send({ ...operation, id: 'wrong-1', kind: 'attempt' });
  assert.deepEqual(calls.map(call => call.name), ['durable-stats']);
  assert.equal(transport.shouldPresent(reward), false);
  calls.length = 0; statsFail = false;
  await transport.send({ ...operation, trackStats: undefined });
  assert.deepEqual(calls.map(call => call.name), ['score'], 'Pre-update outbox receipts do not fabricate historical accuracy');
  context.auth.currentUser.uid = 'someone-else';
  await assert.rejects(transport.send(operation), /Sign in/);
  console.log('PASS: durable statistics handoff, rewards independent of unavailable stats, wrong-answer isolation and legacy compatibility');
})().catch(error => { console.error(error); process.exitCode = 1; });
