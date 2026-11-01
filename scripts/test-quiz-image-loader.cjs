const assert = require('node:assert/strict');
const { createQuizImageLoader } = require('../lib/quiz-image-loader');
async function main() {
  let calls = 0, fail = false;
  const load = createQuizImageLoader(async (source, options) => {
    calls++;
    if (fail) throw Error('decode failed');
    return { source, ...options };
  }, 2);
  const size = { maxWidth: 512, maxHeight: 512 };
  const first = load(1, size);
  assert.equal(load(1, size), first, 'Concurrent decodes share work');
  assert.equal((await first).maxWidth, 512);
  await load(2, size);
  assert.equal(load(1, size), first, 'Recently used decoded photo is reused');
  await load(3, size);
  await load(2, size);
  assert.equal(calls, 4, 'Least recently used photo is evicted');
  await load(2, { maxWidth: 1024, maxHeight: 1024 });
  assert.equal(calls, 5, 'A larger viewport gets a fresh decode');
  fail = true;
  await assert.rejects(load(9, size));
  fail = false;
  assert.equal((await load(9, size)).source, 9, 'Failed photos can retry');
  assert.equal(await load(null, size), null);
  console.log('PASS: bounded decoded-image reuse, concurrent sharing, dimensions, eviction and retries.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
