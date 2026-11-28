// Dependency-injected so frequency, persistence and native event races are testable.
export const AD_STORAGE_KEY = 'doggydex:interstitial:v1';
export const AD_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_AD_AGE_MS = 55 * 60 * 1000;

export function createInterstitialController({ storage, now = Date.now, active, createAd, suppressMusic }) {
  let state = null, storageFailed = false, ad = null, loadedAt = null, loading = false;
  let disposers = [], pending = null, opening = false;
  let writes = Promise.resolve();
  const hydrated = storage.getItem(AD_STORAGE_KEY).then(raw => {
    const saved = raw ? JSON.parse(raw) : {};
    state = { completed: 0, servedAtCount: 0, lastShownAt: 0, runs: [], ...saved };
    if (!Number.isSafeInteger(state.completed) || state.completed < 0
      || !Number.isSafeInteger(state.servedAtCount) || state.servedAtCount < 0
      || state.servedAtCount > state.completed || !Number.isFinite(state.lastShownAt)
      || state.lastShownAt < 0 || !Array.isArray(state.runs)) throw Error('Invalid ad history');
  }).catch(() => { storageFailed = true; });
  function persist() {
    const value = JSON.stringify(state);
    writes = writes.then(() => storage.setItem(AD_STORAGE_KEY, value)).catch(() => { storageFailed = true; });
    return writes;
  }
  function discard() {
    disposers.forEach(remove => remove()); disposers = [];
    ad = null; loadedAt = null; loading = false;
  }
  function finish() {
    if (!pending?.ended || !active()) return;
    const resolve = pending.resolve;
    pending = null; opening = false;
    suppressMusic(false);
    resolve(true);
  }
  function end(failed = false) {
    discard();
    if (!pending) return;
    if (failed && !pending.opened) {
      state.servedAtCount = pending.previous.servedAtCount;
      state.lastShownAt = pending.previous.lastShownAt;
      void persist();
    }
    pending.ended = true;
    finish();
  }
  return {
    async ready() { await hydrated; },
    status() {
      if (storageFailed) return 'Ad history storage error';
      if (!state) return 'Loading ad history';
      const remaining = state.lastShownAt ? Math.max(0, AD_COOLDOWN_MS - (now() - state.lastShownAt)) : 0;
      return `Completed since last ad: ${state.completed - state.servedAtCount}/2\nCooldown remaining: ${Math.ceil(remaining / 1000)}s\nInventory: ${pending ? 'showing' : loadedAt !== null && now() - loadedAt < MAX_AD_AGE_MS ? 'ready' : loading ? 'loading' : 'unavailable'}`;
    },
    async complete(runId) {
      await hydrated;
      if (storageFailed || !runId || state.runs.includes(runId)) return;
      state.completed += 1;
      state.runs = [...state.runs.slice(-127), runId];
      await persist();
    },
    preload() {
      if (storageFailed || pending || opening || loading || !active()) return;
      if (loadedAt !== null && now() - loadedAt < MAX_AD_AGE_MS) return;
      discard(); loading = true;
      try {
        ad = createAd({
          loaded: () => { loading = false; loadedAt = now(); },
          opened: () => { if (pending) pending.opened = true; },
          closed: () => end(), error: () => end(true),
        });
        disposers = ad.disposers;
        ad.load();
      } catch { discard(); }
    },
    // Returns null immediately unless a loaded ad can be used at this exact tap.
    show(isSafe) {
      if (!state || storageFailed || pending || opening || !ad || loadedAt === null
        || now() - loadedAt >= MAX_AD_AGE_MS || !active() || !isSafe()
        || state.completed - state.servedAtCount < 2
        || (state.lastShownAt && now() - state.lastShownAt < AD_COOLDOWN_MS)) return null;
      opening = true;
      const previous = { servedAtCount: state.servedAtCount, lastShownAt: state.lastShownAt };
      state.servedAtCount = state.completed; state.lastShownAt = now();
      const candidate = ad;
      return new Promise(resolve => {
        pending = { resolve, previous, opened: false, ended: false };
        // Persist the reservation before native display, including process death.
        void persist().then(() => {
          if (storageFailed || !active() || !isSafe() || ad !== candidate) { end(true); return; }
          suppressMusic(true);
          try { Promise.resolve(candidate.show()).catch(() => end(true)); }
          catch { end(true); }
        });
      });
    },
    appStateChanged() { finish(); },
    invalidate() { if (!pending) discard(); },
  };
}
