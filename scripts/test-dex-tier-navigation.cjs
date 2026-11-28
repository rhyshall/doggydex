const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const source = fs.readFileSync('app/doggydex.jsx', 'utf8');
const calls = [];
let activeTier = 1, activeLetter = 'A';
const context = vm.createContext({
  useCallback: fn => fn, playTouchSound() {},
  dexScrollRef: { current: { scrollTo: options => calls.push(options) } },
  tierOffsetsRef: { current: new Map(Array.from({ length: 16 }, (_, i) => [i + 1, 500 + i * 400])) },
  breedLetterOffsetsRef: { current: new Map([['A', 400], ['B', 900]]) },
  viewScrollOffsets: { current: { tier: 0, az: 0 } }, restoringView: { current: false },
  availableBreedLetters: ['A', 'B'], collectionView: 'tier',
  setActiveTier: next => { activeTier = typeof next === 'function' ? next(activeTier) : next; },
  setActiveBreedLetter: next => { activeLetter = typeof next === 'function' ? next(activeLetter) : next; },
});
vm.runInContext(source.slice(source.indexOf('const DEX_TIERS ='), source.indexOf('function DexSectionButton')), context);
vm.runInContext(source.slice(source.indexOf('  const scrollToSection ='), source.indexOf('  const awaitingSignIn')), context);
for (let tier = 1; tier <= 16; tier++) {
  vm.runInContext(`scrollToTier(${tier})`, context);
  assert.equal(activeTier, tier);
  assert.equal(calls.at(-1).y, 500 + (tier - 1) * 400 - 12, 'Heading has breathing room above it');
  assert.equal(calls.at(-1).animated, true);
}
const scroll = y => { context.event = { nativeEvent: { contentOffset: { y } } }; vm.runInContext('handleDexScroll(event)', context); };
scroll(1710); assert.equal(activeTier, 4);
scroll(510); assert.equal(activeTier, 1, 'Manual upward scrolling tracks the earlier tier');
assert.equal(context.viewScrollOffsets.current.tier, 510);
context.collectionView = 'az'; scroll(910);
assert.equal(activeLetter, 'B'); assert.equal(activeTier, 1);
assert.equal(context.viewScrollOffsets.current.tier, 510);
assert.equal(context.viewScrollOffsets.current.az, 910);
vm.runInContext("scrollToBreedLetter('B')", context);
assert.equal(calls.at(-1).y, 888, 'A–Z retains the original target offset');
context.restoringView.current = true; scroll(0);
assert.equal(context.viewScrollOffsets.current.az, 910, 'Transient layout scrolls cannot overwrite the saved view position');

// Exercise the actual Tier navigation JSX: two rows, eight enabled buttons each.
const start = source.indexOf("        {collectionView === 'tier' ? <View style={[styles.dexAlphabetNav");
const end = source.indexOf('        {collectionView === \'az\' &&', start);
const expression = source.slice(start, end).trim().slice(1, -1);
const code = babel.transformSync(`const navigation = ${expression};`, {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx'],
}).code;
context.React = { createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }) };
Object.assign(context, { View: 'View', DexSectionButton: 'Button', styles: {}, activeTier: 7, collectionView: 'tier' });
vm.runInContext(code, context);
const nav = vm.runInContext('navigation', context);
assert.equal(nav.children.length, 2);
assert(nav.children.every(row => row.children.length === 8));
const buttons = nav.children.flatMap(row => row.children);
assert.deepEqual(Array.from(buttons, button => button.props.label), Array.from({ length: 16 }, (_, i) => i + 1));
assert(buttons.every(button => !button.props.disabled), 'Incomplete tiers stay selectable');
assert.equal(buttons.filter(button => button.props.active).length, 1);
assert.equal(buttons.find(button => button.props.active).props.label, 7);
console.log('PASS: 16 selectable tiers in two rows, smooth heading jumps, bidirectional scroll tracking, independent view offsets and unchanged A–Z targeting.');
