const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const source = fs.readFileSync('app/doggydex.jsx', 'utf8');
const { code } = babel.transformSync(source, { configFile: false, babelrc: false, plugins: [
  '@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); }, ExportDefaultDeclaration(p) { p.replaceWith(p.node.declaration); },
  } }),
] });
let slots = [], cursor = 0, effects = [], routes = [], tierOptions;
const element = (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } });
// Expand list slots only in this data/permissions test. Windowing is exercised
// with real browser geometry and FlashList in test-dex-virtualization.cjs.
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree,
  ...(tree.props?.children || []).flatMap(nodes),
  ...nodes(tree.props?.ListHeaderComponent),
  ...(tree.type === 'FlashList' ? tree.props.data.flatMap((item, index) => nodes(tree.props.renderItem({ item, index }))) : []),
];
const forbidden = () => { throw Error('Public collection invoked an owner read/write'); };
const noop = () => {};
const props = { publicCollection: { userId: 'other', profile: { username: 'Bandit', totalXP: 100 }, records: {
  beagle: { discovered: true, unlockedCoats: ['beagle__black_tan_white'] },
} } };
const context = vm.createContext({
  React: { createElement: element }, memo: fn => fn,
  ...require('../lib/personalized-progression'), ...require('../lib/progression-rules'),
  ...require('../lib/dex-tier-slots'), trainerPathConfig: require('../lib/trainer-path-rules').config,
  ...require('../lib/dex-collection-controls'), ...require('../lib/dex-list-model'),
  useTransition: () => [false, fn => fn()],
  useDexListNavigation: () => ({ scrollToRow: noop, capture: noop, rememberView: noop, onCommitLayoutEffect: noop, cancel: noop }),
  breedProgressRanks: require('../data/breed-progress-ranks.json'), dogBreedsData: require('../data/dog-breeds.json'),
  isQuizBreedEligible: () => false,
  auth: { currentUser: { uid: 'self' } }, db: {}, storage: {}, onAuthStateChanged: forbidden, onSnapshot: forbidden,
  AsyncStorage: { getItem: forbidden, setItem: forbidden }, upsertUserProfile: forbidden, loadBreedProgress: forbidden,
  getCountFromServer: forbidden, firestoreCollection: (_, name) => name,
  getDocs: () => new Promise(noop), // Catalog is still loading; bundled cards remain browsable.
  getLocalImgAsset: filename => filename || null,
  getLevelProgress: () => ({ level: 1, rank: 'Puppy Trainer', percentage: 10 }),
  getBreedDetailLayout: () => ({ imageHeight: 200 }),
  useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; },
  useRef(initial) { const i = cursor++; return slots[i] ||= { current: initial }; },
  useMemo: fn => fn(), useCallback: fn => fn,
  useEffect(fn, deps) { const i = cursor++; if (!slots[i] || !deps.every((d, index) => slots[i][index] === d)) { slots[i] = deps; effects.push(fn); } },
  useFeatureTour: options => { assert.equal(options.enabled, false); assert.equal(options.uid, null); return { active: false }; },
  useTierVisibility: options => { tierOptions = options; return { onScroll: noop, onLayout: noop }; },
  useDoggyDexPhonetics: () => [false],
  useIsFocused: () => true, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  useRouter: () => ({ canGoBack: () => true, back: () => routes.push('back'), push: forbidden, replace: forbidden }),
  useWindowDimensions: () => ({ width: 390, height: 844 }), useLocalSearchParams: () => ({}),
  requestAnimationFrame: () => 1, cancelAnimationFrame: noop, isSignInTransitionPending: () => false,
  playTouchSound: noop, playSoundEffect: noop, startLobbyMusic: noop, SFX: {}, DoggyDexTheme: { colors: {}, radii: {} },
  Platform: { select: o => o.android }, StyleSheet: { create: o => o }, Animated: { View: 'AnimatedView' },
  ThemedView: 'View', View: 'View', Pressable: 'Button', ThemedText: 'Text', ScrollView: 'Scroll', FlashList: 'FlashList',
  DoggyDexNavigation: 'Navigation', BlurView: 'Blur', MaterialIcons: 'Icon', DoggyDexHeader: 'Header', TrainerRankImage: 'Rank',
  FeatureTutorial: 'Tutorial', SplashTransition: 'Splash', Modal: 'Modal', GameIcon: 'Icon',
  Image: 'Image', BreedPronunciationHeading: 'PronunciationHeading',
  FirstDiscoveryBadge: 'Badge', CollectionMilestoneBadge: 'Milestone',
});
vm.runInContext(code, context);
function render() { cursor = 0; const tree = context.DoggyDexScreen(props); const pending = effects; effects = []; pending.forEach(fn => fn()); return tree; }
render();
let tree = render();
assert.equal(tierOptions.enabled, false);
assert.equal(tierOptions.uid, null);
assert(JSON.stringify(tree).includes("Bandit's DoggyDex"));
assert(!nodes(tree).some(n => n.props.accessibilityLabel === 'Play quiz'));
const cards = () => nodes(tree).filter(n => n.type?.name === 'DexBreedCard');
const beagle = cards().find(n => n.props.breed.id === 'beagle');
assert(beagle.props.breed.isDiscovered);
assert.equal(beagle.props.breed.unlockedCoats.length, 1);
assert(cards().some(n => !n.props.breed.isDiscovered), 'Other breeds retain their unknown state');
beagle.props.toggleBreedExpanded('beagle'); tree = render();
assert(cards().find(n => n.props.breed.id === 'beagle').props.isExpanded);
nodes(tree).find(n => n.type === 'Navigation' && n.props.backLabel === 'Back to trainer profile').props.onBack();
assert.deepEqual(routes, ['back']);
// Switching the public sort view is local UI state and cannot persist owner preferences.
const az = nodes(tree).find(n => n.props.accessibilityLabel === 'View breeds alphabetically');
assert(az); az.props.onPress(); tree = render();
const completed = nodes(tree).find(n => n.type === 'Button' && n.props.children.some(c => c?.props?.children.includes('Completed')));
assert(completed); completed.props.onPress(); tree = render();
assert.equal(cards().length, 0, 'Completed filter uses the target collection');
const all = nodes(tree).find(n => n.type === 'Button' && n.props.children.some(c => c?.props?.children.includes('All')));
all.props.onPress(); tree = render();
beagle.props.openCoatDetail('beagle', 'beagle__black_tan_white'); tree = render();
const modal = nodes(tree).find(n => n.type === 'Modal');
assert.equal(modal.props.visible, true, 'Target collected coat opens the existing detail viewer');
modal.props.onRequestClose(); tree = render();
assert.equal(nodes(tree).find(n => n.type === 'Modal').props.visible, false);
nodes(tree).find(n => n.props.accessibilityLabel === 'View breeds by tier').props.onPress();
for (const selectedTrainerPath of ['companion', 'sleuth', 'adventurer']) {
  props.publicCollection = { ...props.publicCollection, profile: {
    ...props.publicCollection.profile, selectedTrainerPath,
    onboarding: { firstDiscoveryVersion: 3 },
    trainerPathState: { stage: 'complete', processedTiers: [1], wildcardAssignments: {} },
  } };
  render(); tree = render();
  const headings = nodes(tree).filter(n => n.type?.name === 'TierStatus' && !n.props.tier.label);
  assert.deepEqual(headings.map(n => n.props.tier.tierNumber), Array.from({ length: 16 }, (_, i) => i + 1), `${selectedTrainerPath}: every numbered tier has a real heading, even when locked`);
  const tierButtons = nodes(tree).filter(n => n.type?.name === 'DexSectionButton');
  assert.equal(tierButtons.length, 16);
  const rows = nodes(tree).find(n => n.type === 'FlashList').props.data;
  assert(tierButtons.every(n => n.props.disabled === !rows.some(row => !row.breed.isLegendary && !row.breed.isWildcardSlot && row.tier?.tierNumber === n.props.label && !row.breed.isLocked)));
}
console.log('PASS: shared public Dex renders target coats, unknown cards and expansion; no owner reads/writes/tutorial receipts; back navigation');
