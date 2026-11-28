const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const babel = require('@babel/core');
const { PNG } = require('pngjs');

const root = path.resolve(__dirname, '..');
const rankSource = fs.readFileSync(path.join(root, 'lib/progression-store.js'), 'utf8');
const ranks = [...rankSource.matchAll(/minLevel: (\d+), name: '([^']+)'/g)]
  .map(match => ({ level: Number(match[1]), name: match[2] }));
const filename = path.join(root, 'components/trainer-rank-image.jsx');
const { code } = babel.transformSync(fs.readFileSync(filename, 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [() => ({ visitor: {
    ImportDeclaration(p) { p.remove(); },
    ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } }), ['@babel/plugin-transform-react-jsx', { runtime: 'classic' }]],
});
const context = vm.createContext({
  Image: 'Image',
  React: { createElement: (type, props) => ({ type, props }) },
  require: relative => path.resolve(path.dirname(filename), relative),
});
vm.runInContext(code, context);
const mappings = vm.runInContext('RANK_IMAGES', context);
assert.deepEqual(Object.keys(mappings).sort(), ranks.map(rank => rank.name).sort());
const hashes = new Set();
const prompts = require('../assets/images/trainer-ranks/prompts.json');
const gallery = fs.readFileSync(path.join(root, 'assets/images/trainer-ranks/gallery.html'), 'utf8');
let totalBytes = 0;
for (const rank of ranks) {
  const image = context.TrainerRankImage({ rank: rank.name, size: 112 });
  assert(image, `${rank.name} must render artwork`);
  assert.equal(image.type, 'Image');
  assert.equal(image.props.style.width, 112);
  assert.equal(image.props.style.height, 112);
  assert.equal(image.props.contentFit, 'contain');
  assert.equal(image.props.transition, 0);
  const bytes = fs.readFileSync(image.props.source);
  totalBytes += bytes.length;
  const png = PNG.sync.read(bytes);
  assert.equal(png.width, 1254);
  assert.equal(png.height, 1254);
  let transparent = 0, visible = 0;
  for (let i = 3; i < png.data.length; i += 4) {
    if (png.data[i] === 0) transparent++;
    if (png.data[i] > 0) visible++;
  }
  assert(transparent > 0 && visible > 0, `${rank.name} must have real transparent artwork`);
  const hash = createHash('sha256').update(png.data).digest('hex');
  assert(!hashes.has(hash), `${rank.name} must have unique artwork`);
  hashes.add(hash);
  const prompt = prompts.images.find(entry => entry.rank === rank.name);
  assert.equal(prompt.level, rank.level);
  assert.equal(path.basename(image.props.source), `${prompt.id}.png`);
  assert(gallery.includes(`src="${prompt.id}.png"`));
  assert(gallery.includes(`Trainer Level ${rank.level}</small>`));
}
assert.equal(prompts.images.length, ranks.length);
console.log(`PASS: ${ranks.length} ranks have unique mapped transparent 1254px artwork, matching prompts/gallery and stable rendering (${(totalBytes / 1024 / 1024).toFixed(1)} MiB).`);
