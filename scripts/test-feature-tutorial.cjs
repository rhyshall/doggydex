const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost' });
global.window = dom.window;
global.document = dom.window.document;
global.ShadowRoot = dom.window.ShadowRoot;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const rn = require('react-native-web');
const babel = require('@babel/core');
const rules = require('../lib/opening-discovery-rules');
const catalog = Object.fromEntries('abcdefghij'.split('').map(id => [id, { id, name: `Dog ${id}`, tier: 1, coats: [{ id: `${id}-coat`, filename: `${id}.jpg` }] }]));
for (const id of Object.values(rules.STARTER_POOL).flat()) catalog[id] = { id, name: id, coats: [{ id: `${id}-coat`, filename: `${id}.jpg` }] };
let reduced = false;
const preloads = [];
const common = {
  React, ...React, ...rn, setTimeout, clearTimeout,
  ThemedText: rn.Text, MaterialIcons: ({ name }) => React.createElement('span', { 'data-icon': name }),
  Image: Object.assign(({ source }) => React.createElement('img', { src: source }), { loadAsync: async source => { preloads.push(source); return `decoded-${source}`; } }),
  getLocalImgAsset: file => file, useReducedMotion: () => reduced,
};
function load(file, bindings, exports) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
      ImportDeclaration(p) { p.remove(); },
      ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
    } })],
  });
  const context = vm.createContext({ ...common, ...bindings });
  vm.runInContext(code, context);
  return vm.runInContext(`({${exports}})`, context);
}


const writes = []; let fail = false, tour, resolveSave;
const auth = { currentUser: { uid: 'player' } };
const { useFeatureTour } = load('components/feature-tutorial.jsx', {
  DoggyDexTheme: { colors: {}, shadow: {} }, auth, db: {}, doc: (_, ...parts) => parts.join('/'),
  setDoc: async (path, patch) => { writes.push({ path, patch }); if (fail) throw Error('offline'); if (resolveSave === 'wait') await new Promise(resolve => { resolveSave = resolve; }); },
}, 'useFeatureTour');
const root = createRoot(document.getElementById('root'));
function Harness(props) { tour = useFeatureTour(props); return null; }
const render = props => React.act(async () => root.render(React.createElement(Harness, { uid: 'player', enabled: true, feature: 'quiz', ...props })));
async function run() {
  await render(); assert(tour.active); assert.equal(writes.length, 0);
  await React.act(async () => tour.next()); assert.equal(tour.step, 1); assert.equal(writes.length, 0);
  await React.act(async () => root.render(null)); await render(); assert.equal(tour.step, 0, 'Abandoned tutorial restarts');
  fail = true; await React.act(async () => tour.finish()); assert(tour.active); assert(tour.error);
  fail = false; resolveSave = 'wait'; let first, duplicate;
  await React.act(async () => { first = tour.finish(); duplicate = tour.finish(); });
  assert.equal(writes.length, 2, 'Rapid Finish/Skip only writes once');
  await React.act(async () => { resolveSave(); await first; await duplicate; });
  assert(!tour.active); assert.deepEqual(JSON.parse(JSON.stringify(writes.at(-1).patch)), { quizTutorialCompleted: true });
  await render({ feature: 'dex' }); assert(tour.active, 'Collection tutorial is independent');
  resolveSave = null; await React.act(async () => tour.finish());
  assert.deepEqual(JSON.parse(JSON.stringify(writes.at(-1).patch)), { dexTutorialCompleted: true });
  await render({ feature: 'quiz', enabled: false }); assert(!tour.active, 'Persisted completion suppresses later visits');
  await render({ feature: 'notHere', enabled: false }); assert(!tour.active, 'Not Here stays hidden before eligibility');
  await render({ feature: 'notHere', enabled: true }); assert(tour.active, 'First eligible question requires introduction');
  await React.act(async () => root.render(null));
  await render({ feature: 'notHere', enabled: true }); assert(tour.active, 'Leaving before Got It does not complete introduction');
  fail = true; await React.act(async () => tour.finish()); assert(tour.active); assert(tour.error);
  fail = false; await React.act(async () => tour.finish()); assert(!tour.active);
  assert.deepEqual(JSON.parse(JSON.stringify(writes.at(-1).patch)), { notHereTutorialCompleted: true });
  assert.equal(writes.at(-1).path, 'users/player');
  await React.act(async () => root.render(null));
  await render({ feature: 'notHere', enabled: false }); assert(!tour.active, 'Saved completion survives remount');
  auth.currentUser = { uid: 'second-player' };
  await render({ uid: 'second-player', feature: 'notHere', enabled: true }); assert(tour.active, 'Another player gets their own introduction');
  await React.act(async () => root.unmount());
  console.log('PASS: tutorials do not save on entry/steps, abandoned tour retries, save failure retries, finish/skip deduplicate, independent quiz/dex completion.');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
