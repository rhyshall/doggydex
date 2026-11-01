// Catalog conversion can touch hundreds of documents/assets on a cold start.
// Yield between small batches so loading animation and input can keep running.
async function mapQuizCatalog(items, convert, isCancelled = () => false, batchSize = 32) {
  const output = [];
  for (let start = 0; start < items.length; start += batchSize) {
    if (start) await new Promise(resolve => setTimeout(resolve, 0));
    if (isCancelled()) return [];
    for (let i = start; i < Math.min(start + batchSize, items.length); i++) output.push(convert(items[i], i));
  }
  return output;
}

// The visible question gets its first frame before speculative next-photo work.
// A tap still prepares immediately through the existing shared question cache.
function scheduleQuizPreparation(prepare) {
  let cancelled = false, idle, timer;
  const frame = requestAnimationFrame(() => {
    if (cancelled) return;
    const run = () => { if (!cancelled) prepare(); };
    if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(run, { timeout: 500 });
    else timer = setTimeout(run, 32);
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
    if (idle != null && typeof cancelIdleCallback === 'function') cancelIdleCallback(idle);
    if (timer != null) clearTimeout(timer);
  };
}

module.exports = { mapQuizCatalog, scheduleQuizPreparation };
