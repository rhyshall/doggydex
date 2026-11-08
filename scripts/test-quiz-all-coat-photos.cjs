const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/quiz.js', 'utf8');
const breeds = require('../data/dog-breeds.json').breeds;
const assets = fs.readFileSync('lib/local-image-assets.js', 'utf8');
const files = new Set([...assets.matchAll(/'([^']+)': require\(/g)].map(match => match[1]));
const slots = ['', '_two', '_three', '_four', '_five', '_six'];
let roll = 0;
const pickStart = source.indexOf('function pickImageUri(');
const pickEnd = source.indexOf('\nfunction ', pickStart + 1);
const pick = vm.runInNewContext(`(${source.slice(pickStart, pickEnd)})`, { Math: { floor: Math.floor, random: () => roll } });
const start = source.indexOf('      const coatsWithImageFiles =');
const end = source.indexOf('\n      if (isCancelled)', start);
const coats = breeds.flatMap(breed => breed.coats || []);
const context = {
  coatsSnapshot: { docs: coats.map(coat => ({ id: coat.coat_name, data: () => coat })) },
  mapQuizCatalog: async (items, map) => items.map(map), isCancelled: false,
  breedNameById: new Map(), toTitleCaseFromId: id => id,
  getLocalImgAsset: filename => files.has(filename) ? filename : null,
};
(async () => {
  const variants = await vm.runInNewContext(`(async () => { ${source.slice(start, end)}; return resolvedVariants; })()`, context);
  let multi = 0, photos = 0;
  for (const coat of coats.filter(coat => coat.image_exists)) {
    const variant = variants.find(item => item.id === coat.coat_name);
    assert(variant, `Enabled coat loads: ${coat.coat_name}`);
    const expected = slots.filter(slot => coat[`image${slot}_exists`]).map(slot => coat[`img${slot}_filename`]);
    for (const file of expected) {
      assert(files.has(file), `Enabled photo is bundled: ${file}`);
      assert(fs.existsSync('img/' + file), `Photo file exists: ${file}`);
    }
    assert.deepEqual(Array.from(variant.images), expected);
    expected.forEach((file, index) => {
      roll = (index + 0.5) / expected.length;
      assert.equal(pick(variant, null), file, `Every photo is reachable: ${file}`);
    });
    if (expected.length > 1) multi++;
    photos += expected.length;
  }
  console.log(`PASS: ${variants.length} coats, ${multi} with multiple photos; all ${photos} enabled photos load and can be randomly selected.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
