const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const React = require('react');
const { JSDOM } = require('jsdom');
const { createRoot } = require('react-dom/client');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window;
global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
let measure, height;
const animations = [];
const context = vm.createContext({
  React, ...React,
  View: ({ onLayout, children }) => { measure = onLayout; return React.createElement('div', null, children); },
  Animated: {
    Value: class { constructor(value) { this.value = value; } setValue(value) { this.value = value; } },
    View: ({ style, children }) => { height = style.height; return React.createElement('div', null, children); },
    timing: (value, options) => {
      const animation = { options, start() {}, stop() { this.stopped = true; } };
      animations.push(animation); return animation;
    },
  },
  Easing: { quad: x => x * x, inOut: fn => x => x < 0.5 ? fn(x * 2) / 2 : 1 - fn((1 - x) * 2) / 2 },
});
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/smooth-height.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
vm.runInContext(code, context);
const root = createRoot(document.getElementById('root'));
const resize = value => React.act(() => measure({ nativeEvent: { layout: { height: value } } }));
(async () => {
  await React.act(() => root.render(React.createElement(context.SmoothHeight, null, 'Rewards')));
  await resize(120);
  assert.equal(height.value, 0, 'New content does not jump immediately to its measured height');
  assert.equal(animations.at(-1).options.toValue, 120);
  assert.equal(animations.at(-1).options.duration, 320);
  const expanding = animations.at(-1);
  height.value = 60; // Midway through the ongoing expansion.
  await resize(260);
  assert(expanding.stopped, 'A late reward cancels the previous target');
  assert.equal(height.value, 60, 'Retargeting starts at the current height without snapping back');
  assert.equal(animations.at(-1).options.toValue, 260);
  const before = animations.length;
  await resize(260);
  assert.equal(animations.length, before, 'XP text updates with unchanged height do not restart resizing');
  await resize(180);
  assert.equal(animations.at(-1).options.toValue, 180, 'Removing loading text also shrinks smoothly');
  await React.act(() => root.render(React.createElement(context.SmoothHeight, { reduceMotion: true }, 'Rewards')));
  assert.equal(height.value, 180, 'Reduced motion settles immediately');
  assert(animations.at(-1).stopped);
  await React.act(() => root.unmount());
  console.log('PASS: gradual expansion/shrink, mid-animation retargeting, stable measurement and reduced motion.');
})().catch(error => { console.error(error); process.exitCode = 1; });
