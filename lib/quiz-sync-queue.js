// One durable outbox per account. No Firebase/React dependencies: storage and
// transport are injected so crash/retry/order behavior can be exercised directly.
export function createQuizSyncQueue({ storage, send, getUid, shouldPresent = () => true, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, random = Math.random, storagePrefix = 'doggydex.quiz-outbox.v1', compareOperations, requestTimeoutMs = 30000, onDiagnostic = () => {} }) {
  const accounts = new Map();
  const writes = new Map();
  const listeners = new Set();
  const empty = Object.freeze({ pending: [], receipts: [], error: null, ready: false });
  const key = uid => `${storagePrefix}.${uid}`;
  function trim(state) {
    const newestRun = state.receipts.at(-1)?.operation.runId;
    const retain = new Set(state.pending.map(item => item.runId));
    for (const item of state.receipts) {
      if (!item.presented || item.reward.legendaryBreedIds?.length && !item.legendaryPresented) retain.add(item.operation.runId);
    }
    return { ...state, receipts: state.receipts.filter(item => item.operation.runId === newestRun || retain.has(item.operation.runId)) };
  }
  const emit = () => { for (const listener of listeners) listener(); };
  const account = uid => {
    if (!accounts.has(uid)) accounts.set(uid, { state: empty, serial: Promise.resolve(), running: false, timer: null, failures: 0 });
    return accounts.get(uid);
  };
  async function load(uid) {
    const a = account(uid);
    if (!a.loading) a.loading = (async () => {
      const raw = await storage.getItem(key(uid));
      const saved = raw ? JSON.parse(raw) : { pending: [], receipts: [] };
      if (!Array.isArray(saved.pending) || !Array.isArray(saved.receipts)) throw Error('Could not read saved quiz progress.');
      a.state = { ...saved, ready: true, error: null };
      emit();
    })().catch(error => { a.loading = null; a.state = { ...a.state, error: error.message }; emit(); throw error; });
    await a.loading;
    return a;
  }
  async function mutate(uid, change) {
    const a = await load(uid);
    const work = a.serial.then(async () => {
      const next = trim(change(a.state));
      // Publish/dispatch only AFTER durable storage succeeds. This also keeps
      // enqueue and acknowledgement from overwriting each other's snapshots.
      await storage.setItem(key(uid), JSON.stringify({ pending: next.pending, receipts: next.receipts }));
      a.state = { ...next, ready: true };
      emit();
    });
    a.serial = work.catch(() => {});
    return work;
  }
  function retryLater(uid, a, error) {
    onDiagnostic({ queue: storagePrefix, kind: a.state.pending[0]?.kind || 'storage', code: error?.code || 'unknown', pending: a.state.pending.length, retry: a.failures + 1 });
    a.state = { ...a.state, error: error.message || 'Waiting to sync quiz progress.' };
    emit();
    const delay = Math.min(30000, 1000 * 2 ** Math.min(a.failures++, 5)) + Math.floor(random() * 500);
    a.timer = setTimer(() => { a.timer = null; void pump(uid); }, delay);
  }
  async function pump(uid) {
    if (!uid || getUid() !== uid) return;
    const a = account(uid);
    if (a.running || a.timer) return;
    a.running = true;
    try {
      await load(uid);
      while (getUid() === uid) {
        await a.serial;
        const operation = a.state.pending[0];
        if (!operation) break;
        if (compareOperations && [...writes.values()].some(entry => entry.operation.uid === uid
          && compareOperations(entry.operation, operation) < 0
          && !a.state.pending.some(item => item.id === entry.operation.id)
          && !a.state.receipts.some(item => item.operation.id === entry.operation.id))) {
          throw Error('An earlier selection still needs to be saved on this device. Tap Retry Save.');
        }
        let deadline;
        const reward = await Promise.race([
          Promise.resolve().then(() => send(operation)),
          new Promise((_, reject) => {
            deadline = setTimer(() => reject(Object.assign(Error('Sync timed out. Your progress is saved; please retry.'), { code: 'sync/deadline-exceeded' })), requestTimeoutMs);
          }),
        ]).finally(() => clearTimer(deadline));
        // Keep the receipt even if the account changed while the request ran.
        // It belongs exclusively to the original account's local outbox.
        await mutate(uid, state => ({ ...state, error: null,
          pending: state.pending.filter(item => item.id !== operation.id),
          receipts: [...state.receipts, { operation, reward, confirmedAt: now(), presented: !shouldPresent(reward) }],
        }));
        a.failures = 0;
      }
    } catch (error) {
      retryLater(uid, a, error);
    } finally {
      a.running = false;
      // An append may have completed as the worker observed an empty queue.
      if (!a.timer && a.state.pending.length && getUid() === uid) void pump(uid);
    }
  }
  async function persistOperation(operation) {
    if (!operation.uid || !operation.id || !operation.runId) throw Error('Missing quiz operation identity.');
    await mutate(operation.uid, state => {
      if (state.pending.some(item => item.id === operation.id) || state.receipts.some(item => item.operation.id === operation.id)) return state;
      if (['answer', 'attempt'].includes(operation.kind) && (state.pending.some(item => item.runId === operation.runId && item.kind === 'finish')
        || state.receipts.some(item => item.operation.runId === operation.runId && item.operation.kind === 'finish'))) throw Error('This quiz has already ended.');
      const pending = [...state.pending, operation];
      if (compareOperations) pending.sort(compareOperations);
      return { ...state, pending };
    });
    void pump(operation.uid);
  }
  function enqueue(operation) {
    const key = operation.uid + ':' + operation.id;
    const entry = { operation, promise: null };
    writes.set(key, entry);
    entry.promise = persistOperation(operation).then(() => {
      if (writes.get(key) === entry) writes.delete(key);
      emit();
    });
    return entry.promise;
  }
  async function flushPersistence(uid) {
    // Capture appends synchronously, including those still loading storage.
    // Failed local writes remain recoverable; network acknowledgement is separate.
    const pending = [...writes.values()].filter(entry => entry.operation.uid === uid);
    await Promise.all(pending.map(entry => entry.promise.catch(() => enqueue(entry.operation))));
  }
  async function acknowledge(uid, id) {
    await mutate(uid, state => ({ ...state, receipts: state.receipts.map(item => item.operation.id === id ? { ...item, presented: true } : item) }));
  }
  function wake(uid = getUid()) {
    if (!uid) return;
    const a = account(uid);
    if (a.timer) clearTimer(a.timer);
    a.timer = null;
    void pump(uid);
  }
  return {
    enqueue, acknowledge, wake, flushPersistence,
    pendingWrites: uid => [...writes.values()].filter(entry => entry.operation.uid === uid).map(entry => entry.operation),
    acknowledgeRun: (uid, runId) => mutate(uid, state => ({ ...state, receipts: state.receipts.map(item => item.operation.runId === runId ? { ...item, presented: true } : item) })),
    acknowledgeLegendary: (uid, id) => mutate(uid, state => ({ ...state, receipts: state.receipts.map(item => item.operation.id === id ? { ...item, legendaryPresented: true } : item) })),
    snapshot: uid => uid ? account(uid).state : empty,
    subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
    restore: uid => load(uid),
  };
}
