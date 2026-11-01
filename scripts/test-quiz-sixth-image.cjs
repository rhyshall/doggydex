const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const start = source.indexOf('      const coatsWithImageFiles =');
const end = source.indexOf('\n      if (isCancelled)', start);
assert(start >= 0 && end > start);
async function load(sixExists, filename = 'six.jpg', available = true) {
  const data = { breed_id: 'bernese', img_filename: 'one.jpg', image_exists: true,
    img_six_filename: filename, image_six_exists: sixExists };
  const context = { coatsSnapshot: { docs: [{ id: 'bernese__tricolor', data: () => data }] },
    mapQuizCatalog: async (items, map) => items.map(map), isCancelled: false,
    breedNameById: new Map([['bernese', 'Bernese']]), toTitleCaseFromId: value => value,
    getLocalImgAsset: name => name === 'one.jpg' ? 1 : available && name === 'six.jpg' ? 6 : null };
  return vm.runInNewContext(`(async () => { ${source.slice(start, end)}; return resolvedVariants; })()`, context);
}
(async () => {
  assert.deepEqual(Array.from((await load(true))[0].images), [1, 6]);
  for (const args of [[false], [undefined], [true, ''], [true, 'six.jpg', false]]) {
    assert.deepEqual(Array.from((await load(...args))[0].images), [1]);
  }
  const pickStart = source.indexOf('function pickImageUri(');
  const pickEnd = source.indexOf('\nfunction ', pickStart + 1);
  const pick = vm.runInNewContext(`(${source.slice(pickStart, pickEnd)})`, { Math: { random: () => 0.999, floor: Math.floor } });
  assert.equal(pick({ images: [1, 2, 3, 4, 5, 6] }, 1), 6);
  console.log('PASS: sixth image loads and can be selected; disabled, missing and unavailable slots preserve primary fallback.');
})().catch(error => { console.error(error); process.exitCode = 1; });
