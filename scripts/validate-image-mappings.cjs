// Run after refreshing temp/image-catalog-snapshot.json from Firestore.
const fs = require('node:fs');
const path = require('node:path');
const size = require('image-size');
const { buildTrainerCatalog } = require('../lib/default-coats');
const root = path.resolve(__dirname, '..');
const live = require('../temp/image-catalog-snapshot.json');
const bundled = require('../data/dog-breeds.json');
const config = require('../data/trainer-paths-v3.json');
const source = fs.readFileSync(path.join(root, 'lib/local-image-assets.js'), 'utf8');
const files = fs.readdirSync(path.join(root, 'img')).filter(f => /\.(gif|jpe?g|png|webp)$/i.test(f));
const fileSet = new Set(files);
const errors = [];
for (const file of files) {
  try {
    const dimensions = size(fs.readFileSync(path.join(root, 'img', file)));
    if (!dimensions.width || !dimensions.height) throw Error('Invalid dimensions');
    if (!source.includes(`require('../img/${file}')`)) throw Error('Missing asset mapping');
  } catch (e) { errors.push({ file, error: e.message }); }
}
let enabledReferences = 0;
const imageOwners = new Map();
for (const [catalog, coats] of [['firestore', live.coats], ['bundled', bundled.breeds.flatMap(b => b.coats || [])]]) {
  for (const coat of coats) for (const suffix of ['', '_two', '_three', '_four', '_five', '_six']) {
    if (coat[`image${suffix}_exists`] !== true) continue;
    const filename = coat[`img${suffix}_filename`];
    if (!fileSet.has(filename)) errors.push({ catalog, coat: coat.coat_name, filename, error: 'Enabled image is missing or has incorrect case' });
    if (catalog === 'firestore') {
      enabledReferences++;
      const owners = imageOwners.get(filename) || [];
      owners.push(coat.documentId); imageOwners.set(filename, owners);
    }
  }
}
const duplicateAssignments = [...imageOwners].filter(([, owners]) => owners.length > 1);
for (const [filename, owners] of duplicateAssignments) errors.push({ filename, owners, error: 'Image used by multiple coat slots' });
let defaultsChecked = 0;
for (const b of live.breeds) {
  const matches = live.coats.filter(c => c.breed_id === b.breed_id && c.coat_id === b.default_unlock_coat);
  if (matches.length !== 1 || !matches[0].image_exists || !fileSet.has(matches[0].img_filename)) errors.push({ breed: b.breed_id, error: 'Default image unavailable' });
  else defaultsChecked++;
}
let staticReferences = 0;
function scan(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) { scan(file); continue; }
    if (!/\.[jt]sx?$/.test(entry.name)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/(?:require\(\s*|from\s*)['"]([^'"]+\.(?:png|jpe?g|gif|webp))['"]/g)) {
      const ref = match[1];
      if (!ref.startsWith('.') && !ref.startsWith('@/')) continue;
      staticReferences++;
      const target = ref.startsWith('@/') ? path.join(root, ref.slice(2)) : path.resolve(path.dirname(file), ref);
      if (!fs.existsSync(target)) errors.push({ file: path.relative(root, file), reference: ref, error: 'Broken static image reference' });
    }
  }
}
for (const dir of ['app', 'components', 'lib', 'hooks']) scan(path.join(root, dir));
for (const [name, breeds, coats, offline] of [
  ['live', live.breeds, live.coats, false],
  ['offline', bundled.breeds, bundled.breeds.flatMap(b => b.coats || []), true],
]) {
  try { buildTrainerCatalog(breeds, coats, config, filename => fileSet.has(filename), offline); }
  catch (e) { errors.push({ catalog: name, error: e.message }); }
}
const report = { images: files.length, enabledFirestoreReferences: enabledReferences, defaultImagesChecked: defaultsChecked, staticReferences, errors };
fs.writeFileSync(path.join(root, 'reports/image-mapping-validation.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exitCode = 1;
