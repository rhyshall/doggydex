const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { config, starterPath, transition } = require('../lib/trainer-path-rules');
const code = babel.transformSync(fs.readFileSync('components/opening-discovery-screen.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
}).code;
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.children || []).flat(Infinity).flatMap(nodes)];
const copy = tree => typeof tree === 'string' || typeof tree === 'number' ? String(tree) : (tree?.children || []).flat(Infinity).map(copy).join('');
for (const path of Object.keys(config.paths)) {
  let profile = { username: 'Trainer', onboarding: { firstDiscoveryVersion: 3 } };
  const progress = {};
  function act(type, extra = {}) {
    const result = transition(profile, progress, { type, revision: profile.trainerPathState?.revision, ...extra }, () => .25);
    for (const id of result.grants) progress[id] = { discovered: true, unlockedCoats: [config.breeds[id].defaultCoatId] };
    profile = { ...profile, ...result.patch };
  }
  act('prepare'); act('confirm', { breedId: config.paths[path].starters[0] }); act('continue');
  while (profile.trainerPathState.stage !== 'summary') {
    act('pick', { slot: profile.trainerPathState.offer.breedIds.findIndex(id => !progress[id]?.discovered) });
    act('continue');
  }
  const catalog = Object.fromEntries(Object.entries(config.breeds).map(([id, breed]) => [id, { id, name: breed.name, coats: [{ id: breed.defaultCoatId, filename: id + '.jpg' }] }]));
  let state = 0;
  const context = vm.createContext({
    React: { createElement: (type, props, ...children) => ({ type, props, children }), Fragment: 'Fragment' },
    useState: initial => [state++ === 0 ? catalog : initial, () => {}], useRef: current => ({ current }), useEffect() {}, useCallback: fn => fn,
    useRouter: () => ({}), useSafeAreaInsets: () => ({ top: 24, bottom: 16 }), useReducedMotion: () => true,
    getDiscoveryPacing: () => ({}), useWildDiscoveryReveal: () => ({}),
    pathConfig: config, starterPath, StyleSheet: { create: value => value }, DoggyDexTheme: { colors: {} },
    baseTiers: { breeds: {} }, getLocalImgAsset: file => file,
    ScrollView: 'ScrollView', View: 'View', Image: 'Image', ThemedText: 'Text', MaterialIcons: 'Icon', CelebrationConfetti: 'Confetti', Pressable: 'Pressable',
  });
  vm.runInContext(fs.readFileSync('lib/trainer-class-presentation.js', 'utf8').replace('export const', 'const'), context);
  vm.runInContext(code, context);
  assert.equal(context.discoveryNameFontSize('Pug'), 14);
  assert.equal(context.discoveryNameFontSize('Golden Retriever'), 13);
  assert.equal(context.discoveryNameFontSize('Groenendael (Belgian Sheepdog)'), 12);
  const tree = context.OpeningDiscoveryScreen({ user: { uid: 'test' }, profile });
  const rendered = nodes(tree), photos = rendered.filter(n => n.type === 'Image');
  assert.equal(tree.type, 'ScrollView', 'Summary remains vertically scrollable');
  assert.equal(photos.length, 7, 'Starter and all six discoveries appear');
  assert.equal(photos[0].props.source, profile.firstDiscovery.breedId + '.jpg', 'Starter stays featured first');
  assert.deepEqual(new Set(photos.map(n => n.props.source)), new Set(Object.keys(progress).map(id => id + '.jpg')), 'Rendered images match actual grants');
  for (const id of Object.keys(progress)) assert(copy(tree).includes(catalog[id].name), 'Every discovered breed has its name');
  assert(copy(tree).includes("You've discovered your first 7 breeds!"));
  assert(copy(tree).includes('Your DoggyDex Journey Begins!'));
  assert(copy(tree).includes('YOUR CHOSEN STARTER'));
  assert(copy(tree).includes('Your New Discoveries'));
  const labels = rendered.filter(n => n.type === 'Text' && n.props.style?.minHeight === 36);
  assert.equal(labels.length, 6);
  assert(labels.every(n => n.props.style.minHeight === 36 && n.props.style.height === undefined), 'Breed labels reserve two lines and grow for long names');
  assert(labels.every(n => !n.props.numberOfLines && !n.props.adjustsFontSizeToFit && !n.props.minimumFontScale), 'Names are never clamped or shrunk');
  assert(labels.every(n => n.props.style.fontSize >= 12 && n.props.style.fontSize <= 14 && n.props.style.fontWeight === '500' && n.props.style.textAlign === 'center'), 'Names share readable, centered medium typography');
  assert(rendered.some(n => n.type === 'Pressable' && copy(n) === 'Start Your Adventure' && !n.props.disabled), 'Finish action is accessible');
  const grid = rendered.find(n => n.props?.style?.flexWrap === 'wrap');
  assert.equal(grid.children.flat().length, 6);
  assert(grid.children.flat().every(n => n.props.style.width === '31%'), 'Six cards wrap into three columns');
}
console.log('PASS: all three trainer styles render seven actual discoveries, featured starter, six named photos, wrapping grid and finish action.');
