const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { buildDexListRows, findDexSectionIndex } = require('../lib/dex-list-model');
const source = fs.readFileSync('app/doggydex.jsx', 'utf8');
const calls = [];
const breeds = Array.from({ length: 16 }, (_, i) => ({ id: String(i), name: String.fromCharCode(65 + i), progressRank: i + 1 }));
const tierProgress = new Map(breeds.map(b => [b.progressRank, { tierNumber: b.progressRank }]));
const rows = buildDexListRows(breeds, 'tier', tierProgress);
let activeTier = 1, activeLetter = 'A';
const context = vm.createContext({
  useCallback: fn => fn, playTouchSound() {}, findDexSectionIndex, listRows: rows,
  scrollToRow: index => calls.push(index),
  tourScrollOffset: { current: 0 },
  collectionView: 'tier', unlockedTierNumbers: new Set([1, 2, 3, 4, 5, 6, 7]),
  setActiveTier: next => { activeTier = next; }, setActiveBreedLetter: next => { activeLetter = next; },
});
vm.runInContext(source.slice(source.indexOf('const DEX_TIERS ='), source.indexOf('function DexSectionButton')), context);
vm.runInContext(source.slice(source.indexOf('  const scrollToBreedLetter ='), source.indexOf('  const visibilityHandler =')), context);
for (let tier = 1; tier <= 7; tier++) {
  vm.runInContext(`scrollToTier(${tier})`, context);
  assert.equal(activeTier, tier); assert.equal(calls.at(-1), tier - 1, 'Navigate by data index even when the tier has never mounted');
}
const beforeLocked = calls.length;
vm.runInContext('scrollToTier(8)', context);
assert.equal(calls.length, beforeLocked);
vm.runInContext("scrollToBreedLetter('P')", context);
assert.equal(activeLetter, 'P'); assert.equal(calls.at(-1), 15);
const start = source.indexOf("        {collectionView === 'tier' ? <View style={[styles.dexAlphabetNav");
const end = source.indexOf("        {collectionView === 'az' &&", start);
const expression = source.slice(start, end).trim().slice(1, -1);
const code = babel.transformSync(`const navigation = ${expression};`, { configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx'] }).code;
context.React = { createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }) };
Object.assign(context, { View: 'View', DexSectionButton: 'Button', styles: {}, activeTier: 7, collectionView: 'tier' });
vm.runInContext(code, context);
const nav = vm.runInContext('navigation', context);
assert.equal(nav.children.length, 2);
assert(nav.children.every(row => row.children.length === 8));
const buttons = nav.children.flatMap(row => row.children);
assert(buttons.every(button => button.props.disabled === (button.props.label > 7)));
assert.equal(buttons.filter(button => button.props.active).length, 1);
assert.equal(buttons.find(button => button.props.active).props.label, 7);
console.log('PASS: unmounted tier/letter index navigation, locked-tier guards, two-row controls.');
