// Presentation only: callers enqueue IDs returned by a committed server grant.
function createLegendaryCelebrationQueue(onChange) {
  let owner = null, pending = [];
  const events = new Map();
  function reset(uid) {
    pending.forEach(event => event.resolve(false));
    owner = uid; pending = []; events.clear(); onChange([]);
  }
  return {
    reset,
    enqueue(uid, ids, slots, awardedCoats = {}) {
      if (owner !== uid) reset(uid);
      if (!uid) return Promise.resolve(false);
      const allowed = new Set(slots.map(slot => slot.breedId));
      const selected = [...new Set(ids || [])].filter(id => allowed.has(id));
      const promises = selected.map(id => {
        if (!events.has(id)) {
          let resolve;
          const promise = new Promise(done => { resolve = done; });
          const event = { id, uid, promise, resolve, ...(awardedCoats[id] != null ? { coatId: awardedCoats[id] } : {}) };
          events.set(id, event); pending.push(event);
        }
        return events.get(id).promise;
      });
      onChange(pending.map(({ promise, resolve, ...event }) => event));
      return Promise.all(promises).then(results => results.every(Boolean));
    },
    complete(uid, id) {
      const event = pending[0];
      if (!event || owner !== uid || event.id !== id) return;
      pending.shift(); event.resolve(true);
      onChange(pending.map(({ promise, resolve, ...event }) => event));
    },
  };
}
module.exports = { createLegendaryCelebrationQueue };
