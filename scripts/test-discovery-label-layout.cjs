const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const code = babel.transformSync(fs.readFileSync('components/discovery-cards.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
}).code;
let fontScale = 1, measured = 0;
const ctx = vm.createContext({
  React: { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) },
  useState: value => [value, update => { measured = typeof update === 'function' ? update(measured) : update; }],
  memo: component => component, useCallback: fn => fn,
  useRef: current => ({ current }), useEffect() {}, useWindowDimensions: () => ({ fontScale }), useReducedMotion: () => true,
  Animated: { Value: class { interpolate() { return 1; } }, View: 'AnimatedView' },
  StyleSheet: { create: x => x, absoluteFillObject: {} }, View: 'View', Pressable: 'Button', Image: 'Image',
  ThemedText: 'Text', MaterialIcons: 'Icon', getLocalImgAsset: x => x,
});
vm.runInContext(code, ctx);
const flat = node => !node || typeof node !== 'object' ? [] : [node, ...node.children.flat(Infinity).flatMap(flat)];
const breed = { name: 'Nova Scotia Duck Tolling Retriever', coats: [{ filename: 'dog.jpg' }] };
const row = ctx.DiscoveryCards({ breeds: [breed, breed, breed], squarePhoto: true });
const cards = flat(row).filter(n => typeof n.type === 'function');
assert.equal(cards.length, 3);
cards[0].props.onLabelLayout({ nativeEvent: { lines: Array.from({ length: 4 }, () => ({ height: 18 })) } });
assert.equal(measured, 78);
for (fontScale of [1, 1.5, 2, 3]) {
  const tree = ctx.DiscoveryCard({ ...cards[0].props, revealed: true, selected: true, measuredLabelHeight: measured });
  const label = flat(tree).find(n => n.type === 'Text' && Array.isArray(n.props.style) && n.children.includes(breed.name));
  assert.equal(label.props.numberOfLines, undefined, 'Long names must not be truncated');
  assert.equal(label.props.adjustsFontSizeToFit, undefined, 'Labels must not shrink');
  const labelStyle = Object.assign({}, ...label.props.style.filter(Boolean));
  assert.equal(labelStyle.fontSize, 14); assert.equal(labelStyle.fontWeight, '600');
  assert(labelStyle.minHeight >= measured);
  const image = flat(tree).find(n => n.type === 'Image');
  assert.equal(image.props.style.width, image.props.style.height, 'Dog photos remain square');
}
console.log('PASS: three-column labels, measured long-name height, 14sp semibold, no shrinking/truncation, square photos, font scales 1�3.');
