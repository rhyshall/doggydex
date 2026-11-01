// Retain only a few questions' decoded photos; failed loads remain retryable.
function createQuizImageLoader(load, capacity = 12) {
  const cache = new Map();
  return (source, options) => {
    if (!source) return Promise.resolve(null);
    const key = JSON.stringify([source, options.maxWidth, options.maxHeight]);
    if (cache.has(key)) {
      const pending = cache.get(key);
      cache.delete(key);
      cache.set(key, pending);
      return pending;
    }
    const pending = Promise.resolve().then(() => load(source, options)).then(value => {
      if (!value && cache.get(key) === pending) cache.delete(key);
      return value;
    }, error => {
      if (cache.get(key) === pending) cache.delete(key);
      throw error;
    });
    cache.set(key, pending);
    while (cache.size > capacity) cache.delete(cache.keys().next().value);
    return pending;
  };
}
module.exports = { createQuizImageLoader };
