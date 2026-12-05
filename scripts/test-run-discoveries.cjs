const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
// XP calculations are unchanged; this host only needs their display shape.
const getLevelProgress = () => ({ percentage: 25, level: 2, currentLevelXP: 25, xpForNextLevel: 100 });

// Render the actual JSX with a small hook host; no Firebase writes or device needed.
const quiz = fs.readFileSync(require.resolve('../app/quiz.js'), 'utf8');
const components = fs.readFileSync(require.resolve('../components/run-discoveries.jsx'), 'utf8');
const flow = quiz.slice(quiz.indexOf('const GAME_OVER_UNLOCK_PREVIEW_LIMIT'), quiz.indexOf('export default function QuizRoute'));
const { code } = babel.transformSync(components + '\n' + flow, {
  configFile: false, babelrc: false,
  plugins: [() => ({ visitor: {
    ImportDeclaration(path) { path.remove(); },
    ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } }), ['@babel/plugin-transform-react-jsx', { runtime: 'classic' }]],
});
let state = [], cursor = 0;
class Value {
  constructor(value) { this.value = value; }
  interpolate() { return this.value; }
}
const context = vm.createContext({
  React: { createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } }) },
  useState(initial) {
    const index = cursor++;
    if (!(index in state)) state[index] = initial;
    return [state[index], value => { state[index] = value; }];
  },
  useRef: current => ({ current }), useMemo: fn => fn(), useEffect: () => {},
  RNAnimated: { Value, View: 'AnimatedView' },
  StyleSheet: { create: styles => styles },
  DoggyDexTheme: { colors: {} }, quizStyles: {}, getLevelProgress,
  View: 'View', FlatList: 'FlatList', Modal: 'Modal', Pressable: 'Pressable',
  SmoothHeight: 'SmoothHeight',
  TrainerRankImage: 'TrainerRankImage',
  ThemedText: 'Text', MaterialIcons: 'Icon', Image: 'Image', SafeAreaView: 'SafeAreaView',
});
vm.runInContext(code, context);
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...(tree.props?.children || []).flatMap(nodes)];
}
function render(events) {
  cursor = 0;
  return context.GameOverRewardFlow({ visible: true, score: 40, xpStartTotal: 100, xpEndTotal: 200, events });
}
for (const count of [0, 1, 2, 3, 4, 30, 45]) {
  // First two hooks represent the completed reveal and image preload.
  state = [true, true, false, false];
  const events = Array.from({ length: count }, (_, index) => ({
    id: `discovery-${index}`, type: 'combined', name: `Breed ${index} · Coat ${index}`, imageSource: index + 1,
  }));
  const original = JSON.stringify(events);
  let tree = render(events), all = nodes(tree);
  assert.equal(all.filter(n => n.type === context.RunDiscoveryCard).length, Math.min(count, 3));
  for (const card of all.filter(n => n.type === context.RunDiscoveryCard)) {
    const thumbnail = nodes(context.RunDiscoveryCard(card.props)).find(n => n.type === 'Pressable');
    thumbnail.props.onPress();
    const modal = nodes(render(events)).find(n => n.type === context.RunDiscoveriesModal);
    assert.equal(modal.props.visible, true);
    assert.equal(modal.props.selectedImage, card.props.event);
    const modalTree = context.RunDiscoveriesModal(modal.props);
    assert(nodes(modalTree).some(n => n.type === 'Image' && n.props.source === card.props.event.imageSource && n.props.contentFit === 'contain'));
    assert(nodes(modalTree).some(n => n.props.children.includes('Back to Game Over')));
    modalTree.props.onRequestClose();
    assert.equal(nodes(render(events)).find(n => n.type === context.RunDiscoveriesModal).props.visible, false);
    assert.equal(JSON.stringify(events), original, 'Closing a game over photo preserves run results');
  }
  const open = all.find(n => n.type === 'Pressable' && n.props.accessibilityLabel?.startsWith('View all'));
  assert.equal(Boolean(open), count > 3);
  if (open) {
    assert.equal(open.props.accessibilityLabel, `View all ${count} discoveries`, 'Combined entries count as one card');
    open.props.onPress();
    tree = render(events);
    const modal = nodes(tree).find(n => n.type === context.RunDiscoveriesModal);
    assert.equal(modal.props.visible, true);
    assert.equal(modal.props.events.length, count);
    assert.equal(modal.props.breedCount, count);
    assert.equal(modal.props.coatCount, count);
    const modalTree = context.RunDiscoveriesModal(modal.props);
    assert.equal(nodes(modalTree).find(n => n.type === 'FlatList').props.data.length, count);
    const done = nodes(modalTree).find(n => n.type === 'Pressable');
    done.props.onPress();
    assert.equal(nodes(render(events)).find(n => n.type === context.RunDiscoveriesModal).props.visible, false);
    open.props.onPress();
    modalTree.props.onRequestClose(); // Android Back / web Escape uses the same close path.
    assert.equal(nodes(render(events)).find(n => n.type === context.RunDiscoveriesModal).props.visible, false);
    assert.equal(JSON.stringify(events), original, 'Closing discoveries preserves run results');
  }
}
state = [true, true, false, false];
const mixed = render([
  { type: 'coat', id: 'coat' }, { type: 'rank', id: 'rank' },
  { type: 'combined', id: 'combined' }, { type: 'complete', id: 'complete', coatId: 'c', isNewBreed: false },
  { type: 'breed', id: 'breed' },
]);
const mixedModal = nodes(mixed).find(n => n.type === context.RunDiscoveriesModal);
assert.equal(mixedModal.props.events.length, 4, 'Rank events are not discovery cards');
assert.equal(mixedModal.props.breedCount, 2);
assert.equal(mixedModal.props.coatCount, 3);
for (const name of ['Chief Treat Officer', 'Supreme Dog Park Supervisor']) {
  const recap = render([{ type: 'rank', name, level: 40, emoji: '??' }]);
  assert.equal(nodes(recap).find(n => n.type === 'TrainerRankImage').props.rank, name);
  assert(!nodes(recap).some(n => n.type === 'Text' && n.props.children.includes('??')), 'Stale receipts cannot render broken emoji');
}
for (const [type, label] of [['combined', 'New Breed + Coat!'], ['coat', 'New Coat Unlocked!'], ['breed', 'New Breed Discovered!'], ['complete', 'Breed Complete!']]) {
  const card = context.RunDiscoveryCard({ event: { type, name: 'Breed · Coat', imageSource: 1 } });
  assert(nodes(card).some(n => n.props.children.includes(label)));
  assert(nodes(card).some(n => n.props.children.includes('Breed · Coat')));
  assert(nodes(card).some(n => n.type === 'Image' && n.props.source === 1));
}
// Enlarge a thumbnail without dismissing/unmounting the discovery list.
state = []; cursor = 0;
let closed = 0;
const previewEvent = { id: 'preview', type: 'combined', name: 'Beagle - Tricolor', imageSource: 123 };
const previewProps = { visible: true, events: [previewEvent], breedCount: 1, coatCount: 1, onClose: () => closed++ };
const renderPreview = () => { cursor = 0; return context.RunDiscoveriesModal(previewProps); };
let previewTree = renderPreview();
const row = nodes(previewTree).find(n => n.type === 'FlatList').props.renderItem({ item: previewEvent });
const thumbnail = nodes(context.RunDiscoveryCard(row.props)).find(n => n.type === 'Pressable');
assert.equal(thumbnail.props.accessibilityLabel, 'Enlarge Beagle - Tricolor');
thumbnail.props.onPress();
previewTree = renderPreview();
assert(nodes(previewTree).some(n => n.type === 'Image' && n.props.source === 123 && n.props.contentFit === 'contain'));
assert(nodes(previewTree).some(n => n.type === 'FlatList'), 'Keep list mounted to preserve scroll position');
previewTree.props.onRequestClose();
assert.equal(closed, 0, 'Android Back closes the image first');
assert(!nodes(renderPreview()).some(n => n.props.accessibilityLabel === 'Close image preview'));
thumbnail.props.onPress();
previewTree = renderPreview();
nodes(previewTree).find(n => n.props.accessibilityLabel === 'Close image preview').props.onPress();
assert.equal(closed, 0);
renderPreview().props.onRequestClose();
assert.equal(closed, 1, 'Back from the list still returns to results');
const placeholder = context.RunDiscoveryCard({ event: { type: 'breed', name: 'Missing image' }, onImagePress() {} });
assert(!nodes(placeholder).some(n => n.type === 'Pressable'), 'Missing images do not offer an empty preview');
const zeroTotals = context.RunDiscoveryTotals({ breedCount: 0, coatCount: 2 });
assert(!JSON.stringify(zeroTotals).includes('0 Breeds Discovered'));
assert(JSON.stringify(zeroTotals).includes('2 Coats Unlocked'));
assert(JSON.stringify(context.RunDiscoveryTotals({ breedCount: 1, coatCount: 0 })).includes('1 Breed Discovered'));
let resultsLayouts = 0;
babel.transformSync(quiz, {
  configFile: false, babelrc: false, code: false,
  parserOpts: { plugins: ['jsx'] },
  plugins: [() => ({ visitor: {
    JSXElement(path) {
      if (path.node.openingElement.name.name !== 'GameOverRewardFlow') return;
      resultsLayouts++;
      const scroll = path.findParent(parent => parent.isJSXElement());
      assert.equal(scroll.node.openingElement.name.name, 'ScrollView');
      const panel = scroll.findParent(parent => parent.isJSXElement());
      const actions = [];
      panel.traverse({ JSXElement(child) {
        if (child.node.openingElement.name.name !== 'Pressable') return;
        const handler = child.node.openingElement.attributes.find(attr => attr.name?.name === 'onPress');
        const expression = handler?.value?.expression;
        const action = expression?.type === 'ConditionalExpression' ? expression.alternate : expression;
        const name = action?.name || (action?.type === 'ArrowFunctionExpression'
          && action.body?.type === 'CallExpression' && action.body.callee?.name === 'transitionFromResults'
          ? action.body.arguments[0]?.name : null);
        if (!['handlePlayAgain', 'goHomeWithSpinner'].includes(name)) return;
        assert(!child.findParent(parent => parent === scroll), 'Primary actions stay outside scrolling content');
        actions.push(name);
      } });
      assert.deepEqual(actions, ['handlePlayAgain', 'goHomeWithSpinner']);
    },
  } })],
});
assert.equal(resultsLayouts, 2, 'Native and web result layouts both checked');
console.log('Discovery previews (0–45), actual card counts, full list, Done/Back, preserved results, totals, shared cards, and both fixed action footers passed.');

// New-breed cards share the same secondary coat label in preview and full list.
for (const type of ['breed', 'combined', 'complete']) {
  const card = context.RunDiscoveryCard({ event: { type, name: 'Husky', coatName: 'Black & White' } });
  assert(nodes(card).some(n => n.props.children.includes('Husky')));
  assert(nodes(card).some(n => n.props.children.includes('Black & White')));
}
state = [true, true, false, false]; cursor = 0;
const progress = context.GameOverRewardFlow({ visible: true, score: 40, xpStartTotal: 22260, xpEndTotal: 22360, events: [] });
assert(nodes(progress).some(n => n.props.children.join('') === '22,260 XP total'));
assert.equal((quiz.match(/Best Streak/g) || []).length, 2);
assert(!quiz.includes('Run streak'));
console.log('PASS: awarded coat subtitles, formatted XP, and Best Streak on both platforms.');

const styleSource = fs.readFileSync('styles/quizStyles.js', 'utf8').replace(/^import .*;$/gm, '').replace('export const quizStyles', 'const quizStyles');
const layoutStyles = vm.runInNewContext(styleSource + '\nquizStyles', {
  Platform: { OS: 'android', select: options => options.android || options.default },
  StyleSheet: { create: value => value, absoluteFillObject: {} },
  DoggyDexTheme: { colors: {}, shadows: {}, radii: {}, borderRadius: {}, spacing: {} },
  DOGGYDEX_CORAL_RED: '', DOGGYDEX_ORANGE: '',
});
assert(layoutStyles.gameOverRewardFlow.marginTop >= 0, 'Measured reward content must not extend above its clipping container');
assert.equal(layoutStyles.gameOverRewardChips.flexDirection, 'row');
assert.equal(layoutStyles.gameOverRewardChips.flexWrap, 'wrap');
assert(layoutStyles.gameOverMoreButton.minHeight >= 44, 'Discovery button has a comfortable touch target');
console.log('PASS: unclipped reward inset, wrapping counter row and discovery touch target.');
