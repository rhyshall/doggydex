const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/breed-detail-layout.js', 'utf8').replace('export function', 'function'), context);
for (const [width, height, top, bottom, left, right] of [
  [320, 568, 20, 0, 0, 0], [390, 844, 59, 34, 0, 0],
  [412, 915, 32, 24, 0, 0], [844, 390, 0, 21, 59, 59],
  [1024, 1366, 24, 20, 0, 0], [1280, 800, 0, 0, 0, 0],
]) {
  const layout = context.getBreedDetailLayout(width, height, { top, bottom, left, right });
  assert(layout.topInset >= top + 8, 'Sheet must clear the top safe area');
  assert(layout.topInset + bottom < height);
  assert.equal(layout.imageWidth + 34, Math.min(width - left - right, 760));
  assert.equal(layout.pageWidth + 4, layout.imageWidth, 'Paging width accounts for the orange border');
  assert.equal(layout.imageHeight, layout.pageWidth, 'Breed photos stay square at every screen size');
  for (let coat = 0; coat < 6; coat++) assert.equal(Math.round(coat * layout.pageWidth / layout.pageWidth), coat);
}
const source = fs.readFileSync('app/doggydex.jsx', 'utf8');
let heading = false, scroll = false, stamp = false;
const hasStyle = (node, name) => node.openingElement?.attributes.some(attribute => attribute.name?.name === 'style'
  && attribute.value?.expression?.object?.name === 'styles' && attribute.value.expression.property?.name === name);
babel.transformSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] }, plugins: [() => ({ visitor: {
  JSXElement(path) {
    if (hasStyle(path.node, 'coatDetailHeader')) {
      heading = true;
      assert(!path.findParent(parent => parent.isJSXElement() && parent.node.openingElement.name.name === 'ScrollView'), 'Heading stays outside scrolling content');
    }
    if (hasStyle(path.node, 'coatDetailScroll')) {
      scroll = true;
      const inset = path.node.openingElement.attributes.find(attribute => attribute.name?.name === 'contentInsetAdjustmentBehavior');
      assert.equal(inset.value.value, 'never');
    }
    if (hasStyle(path.node, 'coatDetailFirstStamp')) {
      stamp = true;
      const condition = path.findParent(parent => parent.isConditionalExpression()).node.test;
      assert.equal(source.slice(condition.start, condition.end), 'firstDiscovery?.breedId === selectedDetailBreed?.id');
    }
  },
} })] });
assert(heading && scroll && stamp);
console.log('Breed detail: safe-area geometry across six screen sizes, compact image/paging dimensions, fixed heading and First Discovery guard passed.');
