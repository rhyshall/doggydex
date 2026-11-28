const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { PNG } = require('pngjs');
function load(file, bindings) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    configFile: false, babelrc: false,
    plugins: [() => ({ visitor: {
      ImportDeclaration(p) { p.remove(); },
      ExportNamedDeclaration(p) { if (p.node.declaration) p.replaceWith(p.node.declaration); else p.remove(); },
    } }), ['@babel/plugin-transform-react-jsx', { runtime: 'classic' }]],
  });
  const context = vm.createContext(bindings);
  vm.runInContext(code, context);
  return context;
}
const progression = load('lib/progression-store.js', { ...require('../lib/progression-rules'), breedProgressRanks: require('../data/breed-progress-ranks.json') });
const ranks = vm.runInContext('TRAINER_RANKS', progression);
const artwork = load('components/trainer-rank-image.jsx', { require: path => path });
const images = vm.runInContext('RANK_IMAGES', artwork);
const thumbnails = load('components/rank-thumbnails.js', { require: path => path });
const thumbs = vm.runInContext('RANK_THUMBNAILS', thumbnails);
const detailModule = load('components/rank-details.js', { require: path => path });
const details = vm.runInContext('RANK_DETAILS', detailModule);
assert.deepEqual(Object.keys(details).sort(), Object.keys(images).sort());
let detailBytes = 0;
for (const rank of ranks) {
  const variants = {};
  for (const variant of ['color', 'locked']) {
    const bytes = fs.readFileSync(details[rank.name][variant].replace('../', ''));
    detailBytes += bytes.length;
    const png = PNG.sync.read(bytes);
    assert.equal(png.width, 704);
    assert.equal(png.height, 704);
    assert(png.data.some((value, i) => i % 4 === 3 && value === 0), 'Detail transparency preserved');
    variants[variant] = png.data;
  }
  for (let i = 0; i < variants.locked.length; i += 4) {
    assert.equal(variants.locked[i + 3], variants.color[i + 3], 'Locked detail preserves alpha');
    assert.equal(variants.locked[i], variants.locked[i + 1], 'Locked detail is grayscale');
    assert.equal(variants.locked[i], variants.locked[i + 2], 'Locked detail is grayscale');
  }
}
assert.deepEqual(Object.keys(thumbs).sort(), Object.keys(images).sort());
let thumbnailBytes = 0;
for (const rank of ranks) {
  const bytes = fs.readFileSync(thumbs[rank.name].replace('../', ''));
  thumbnailBytes += bytes.length;
  const png = PNG.sync.read(bytes);
  assert.equal(png.width, 256);
  assert.equal(png.height, 256);
  assert(png.data.some((value, i) => i % 4 === 3 && value === 0), 'Transparency preserved');
}
let selected = null;
const context = load('components/rank-armoury.jsx', {
  React: { createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) }) },
  memo: value => value, useState: () => [selected, value => { selected = value; }], useCallback: value => value,
  useId: () => ':test:', useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  TRAINER_RANKS: ranks, getTrainerRank: progression.getTrainerRank, RANK_DETAILS: details, RANK_THUMBNAILS: thumbs,
  DoggyDexTheme: { colors: {}, shadow: {} }, StyleSheet: { create: value => value },
  ...Object.fromEntries(['View', 'Pressable', 'Modal', 'ScrollView', 'ThemedText', 'MaterialIcons', 'Svg', 'Defs', 'Filter', 'FeColorMatrix', 'SvgImage', 'Image', 'TrainerRankImage'].map(name => [name, name])),
});
const render = level => vm.runInContext(`RankArmoury({level:${level}})`, context);
for (const locked of [false, true]) {
  const art = context.BadgeArtwork({ rank: 'Alpha of the Pack', locked, detail: true });
  assert.equal(art.type, 'Image', 'Popup avoids runtime SVG filtering');
  assert.equal(art.props.source, details['Alpha of the Pack'][locked ? 'locked' : 'color']);
  assert.equal(art.props.cachePolicy, 'memory-disk');
}
console.log(`Popup assets: ${Math.round(detailBytes / 1024)} KiB for both variants of all ${ranks.length} ranks.`);
const tileComponent = vm.runInContext('RankTile', context);
function nodes(tree, predicate) {
  if (!tree || typeof tree !== 'object') return [];
  return [...(predicate(tree) ? [tree] : []), ...(tree.children || []).flatMap(child => nodes(child, predicate))];
}
for (let level = 1; level <= 300; level++) {
  const tree = render(level);
  const tiles = nodes(tree, node => node.type === tileComponent);
  assert.equal(tiles.length, ranks.length);
  assert.equal(tiles.filter(tile => tile.props.status === 'Current Rank').length, 1);
  assert.equal(tiles.filter(tile => tile.props.status !== 'Locked').length, ranks.filter(rank => rank.minLevel <= level).length);
  for (let i = 0; i < ranks.length; i++) {
    assert.equal(tiles[i].props.rank.name, ranks[i].name);
    assert.equal(tiles[i].props.status === 'Locked', ranks[i].minLevel > level);
  }
  const counter = nodes(tree, node => node.type === 'ThemedText' && node.children.includes(' Unlocked'))[0];
  assert.equal(counter.children[0], ranks.filter(rank => rank.minLevel <= level).length);
  assert.equal(counter.children[2], ranks.length);
}
const last = nodes(render(1), node => node.type === tileComponent).at(-1);
const pressable = tileComponent(last.props).children[0];
pressable.props.onPress();
assert.equal(selected.name, ranks.at(-1).name);
let modal = nodes(render(1), node => node.type === 'Modal')[0];
assert(modal);
assert(nodes(modal, node => node.type === 'ThemedText' && node.children.includes('Locked')).length);
assert(nodes(modal, node => node.type === 'ThemedText' && node.children.includes(250)).length);
// While details are open, a level update must immediately change their status.
assert(nodes(render(250), node => node.type === 'ThemedText' && node.children.includes('Current Rank')).length);
modal.props.onRequestClose();
assert.equal(nodes(render(250), node => node.type === 'Modal').length, 0);
const matrix = vm.runInContext('LOCKED_MATRIX', context).split(' ').map(Number);
for (let c = 0; c < 5; c++) assert.equal(matrix[c], matrix[c + 5]);
assert.equal(matrix[18], 1, 'Original alpha preserved');
assert(Math.abs(matrix[0] + matrix[1] + matrix[2] - .85) < .00001);
const profile = fs.readFileSync('app/profile.jsx', 'utf8');
assert(profile.indexOf('<RankArmoury') > profile.indexOf('TRAINER STATS'));
console.log(`PASS: ${ranks.length} original-art thumbnails (${Math.round(thumbnailBytes / 1024)} KiB), all thresholds through Level 300, live counters/status, modal selection/dismissal and grayscale matrix.`);
