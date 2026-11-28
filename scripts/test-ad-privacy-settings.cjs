const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const source = fs.readFileSync('components/ad-privacy-options.jsx', 'utf8');
const code = babel.transformSync(source, { configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); },
    ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
}).code;
function render(required, busy = false, platform = 'android') {
  const ctx = vm.createContext({
    React: { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) },
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect() {}, useRef: current => ({ current }), useIsFocused: () => true,
    getAdConsentState: () => ({ required, busy }), Platform: { OS: platform },
    View: 'View', Pressable: 'Pressable', ThemedText: 'Text',
  });
  vm.runInContext(code, ctx);
  return ctx.AdPrivacyOptions();
}
assert.equal(render(false), null);
assert.equal(render(true, false, 'web'), null);
assert.equal(render(true, false, 'ios'), null);
const visible = render(true);
assert(JSON.stringify(visible).includes('Manage Ad Consent'));
assert(JSON.stringify(visible).includes('PRIVACY & ADVERTISING'));
assert.equal(visible.children.find(child => child?.type === 'Pressable').props.disabled, false);
const pending = render(true, true);
assert.equal(pending.children.find(child => child?.type === 'Pressable').props.disabled, true);
assert(fs.readFileSync('app/settings.jsx', 'utf8').includes('<AdPrivacyOptions />'));
assert(fs.readFileSync('components/eligible-root-layout.jsx', 'utf8').includes('<AdConsentProvider />'));
console.log('PASS: Android SDK-required consent option, busy state, Settings and startup wiring');
