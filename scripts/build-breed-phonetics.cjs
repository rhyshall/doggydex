// Copy reviewed, authored values; never infer pronunciation from a breed name.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { breeds } = require('../data/dog-breeds.json');
const index = {};
for (const breed of breeds) {
  const value = breed.phoneticPronunciation;
  if (!value || !/[A-Z]/.test(value) || !/^[A-Za-z ()-]+$/.test(value)) throw Error(`Missing reviewed pronunciation: ${breed.breed_id}`);
  if (index[breed.breed_id]) throw Error(`Duplicate breed: ${breed.breed_id}`);
  index[breed.breed_id] = value;
}
const target = path.join(root, 'data/breed-phonetics.json');
const output = JSON.stringify(index, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== output) throw Error('Run node scripts/build-breed-phonetics.cjs to refresh the lightweight pronunciation index.');
} else fs.writeFileSync(target, output);
console.log(`Reviewed pronunciation coverage: ${breeds.length}/${breeds.length} breeds.`);
