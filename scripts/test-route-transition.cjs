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
let focused = true;
const Platform = { OS: 'web' };
const context = vm.createContext({
  React, Platform, useIsFocused: () => focused,
  View: ({ children, style, dataSet }) => React.createElement('div', {
    style, 'data-route-transition': dataSet.routeTransition,
  }, children),
});
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/route-transition.jsx', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); },
    ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
vm.runInContext(code, context);
const root = createRoot(document.getElementById('root'));
const render = () => root.render(React.createElement(context.RouteTransition, null,
  React.createElement('input', { defaultValue: 'Preserved page state' })));
(async () => {
  await React.act(render);
  const input = document.querySelector('input');
  const wrapper = document.querySelector('[data-route-transition]');
  assert.equal(wrapper.style.animationName, '', 'New pages must not start transparent');
  focused = false;
  await React.act(render);
  assert.equal(wrapper.style.animationName, '');
  focused = true;
  await React.act(render);
  assert.equal(wrapper.style.animationName, '', 'Back navigation must not replay a fade');
  assert.equal(document.querySelector('input'), input, 'Focusing a page preserves its state and DOM');
  Platform.OS = 'ios';
  await React.act(render);
  assert.equal(document.querySelector('[data-route-transition]'), null, 'Native navigation owns its animation without a second fade');
  await React.act(() => root.unmount());
  const css = fs.readFileSync('app/global.css', 'utf8');
  assert(!css.includes('doggydex-page-enter'), 'No global page-opacity animation');
  for (const file of ['components/eligible-root-layout.jsx', 'components/eligible-root-layout.web.jsx', 'components/account-access-gate.jsx']) {
    const source = fs.readFileSync(file, 'utf8');
    assert.match(source, /screenLayout=\{renderRouteTransition\}/, file);
    assert.match(source, /animation: 'none'/, file);
    assert(!/options=\{\{[^}]*animation:/.test(source), `${file}: route overrides must not bypass the shared transition`);
  }
  console.log('PASS: visible web push/back content, preserved page state, and fade-free root navigators.');
})().catch(error => { console.error(error); process.exitCode = 1; });
