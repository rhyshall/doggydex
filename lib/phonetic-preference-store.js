// One store per player. Storage is injected so races and failures can be tested.
// Start fresh after the initial rollout; only a new Settings choice opts in.
// Do not migrate the old v1 value, which may already have been enabled.
export function phoneticPreferenceKey(uid) {
  return `doggydex:show-breed-pronunciations:v2:${uid || 'guest'}`;
}

export function createPhoneticPreferenceStore(storage, key, defaultEnabled = false) {
  let enabled = defaultEnabled, committed = defaultEnabled, revision = 0, loading, writes = Promise.resolve();
  const listeners = new Set();
  const notify = () => listeners.forEach(listener => listener());
  return {
    getSnapshot: () => enabled,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    initialize() {
      if (!loading) {
        const initialRevision = revision;
        loading = storage.getItem(key).then(value => {
          committed = value == null ? defaultEnabled : value === 'true';
          if (revision === initialRevision) { enabled = committed; notify(); }
        }).catch(error => { loading = null; throw error; });
      }
      return loading;
    },
    setEnabled(value) {
      const change = ++revision;
      enabled = Boolean(value);
      notify();
      // Serialize rapid toggles: the last choice must be the persisted choice.
      const write = writes.catch(() => {}).then(async () => {
        if (loading) await loading.catch(() => {});
        await storage.setItem(key, String(Boolean(value)));
        committed = Boolean(value);
      });
      writes = write;
      return write.catch(error => {
        if (revision === change) { enabled = committed; notify(); }
        throw error;
      });
    },
  };
}
