const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window; global.document = dom.window.document; global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const root = createRoot(document.getElementById('root'));
const timers = new Map(), finished = [];
const sounds = [];
let timerId = 0, active = true;
let reward = { id: 'coat', breedName: 'Beagle', coats: [{ name: 'Blue Merle', imageSource: 'coat-one' }, { name: 'Golden', imageSource: 'coat-two' }] };
const onFinished = value => finished.push(value);
const view = ({ children, pointerEvents }) => React.createElement('div', { 'data-pointer': pointerEvents }, children);
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/coat-discovery-notification.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(path) { path.remove(); }, ExportNamedDeclaration(path) { path.replaceWith(path.node.declaration); },
  } })],
});
const context = vm.createContext({ React, ...React, View: view, ThemedText: view,
  playSoundEffect: sound => sounds.push(sound), SFX: { COAT_UNLOCK: 'coatUnlock', STARTER_BONUS: 'starterBonus' },
  Image: ({ source }) => React.createElement('img', { src: source }), MaterialIcons: () => null,
  StyleSheet: { create: value => value }, useWindowDimensions: () => ({ width: 390, height: 844 }), useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }), coatNotificationPosition: require('../lib/coat-notification-position').coatNotificationPosition,
  Animated: { Value: class { setValue() {} interpolate() { return 1; } }, View: view,
    sequence: () => ({ start() {}, stop() {} }), timing: () => ({ start() {}, stop() {} }), delay: () => ({}) },
  Easing: { out: value => value, back: () => ({}) },
  setTimeout: (fn, ms) => { timers.set(++timerId, { fn, ms }); return timerId; }, clearTimeout: id => timers.delete(id),
});
vm.runInContext(code, context);
const render = () => root.render(React.createElement(context.CoatDiscoveryNotification, { key: reward.id, reward, active, reduceMotion: false, onFinished }));
const advance = async () => React.act(async () => {
  const [id, timer] = [...timers.entries()][0];
  assert.equal(timer.ms, reward.kind === 'starter' ? 1800 : 2800); timers.delete(id); timer.fn();
});
(async () => {
  await React.act(async () => render());
  assert.match(document.body.textContent, /New Coat!Blue MerleBeagle/);
  assert.deepEqual(sounds, ['coatUnlock']);
  assert.equal(document.querySelector('img').getAttribute('src'), 'coat-one');
  assert.equal(document.querySelector('[data-pointer]').getAttribute('data-pointer'), 'none');
  const originalTimer = [...timers.keys()][0];
  await React.act(async () => render());
  assert.equal([...timers.keys()][0], originalTimer, 'Question rerenders do not reset the notification');
  assert.equal(sounds.length, 1, 'Rerenders do not repeat the sound');
  await advance();
  assert.equal(finished.length, 0, 'Receipt stays pending until every coat has appeared');
  assert.match(document.body.textContent, /Golden/);
  assert.equal(sounds.length, 2, 'Each coat plays its notification sound');
  assert.equal(document.querySelectorAll('img').length, 1, 'Notifications cannot overlap');
  assert.equal(document.querySelector('img').getAttribute('src'), 'coat-two');
  active = false; await React.act(async () => render());
  assert.equal(timers.size, 0); assert.equal(document.body.textContent, '');
  active = true; await React.act(async () => render());
  await advance(); assert.deepEqual(finished, [reward]);
  reward = { id: 'starter', kind: 'starter', bonusXP: 10, coats: [{ name: 'Starter Bonus' }] };
  await React.act(async () => render());
  assert.match(document.body.textContent, /STARTER BONUS!\+10 XP/);
  assert.equal(document.querySelectorAll('img').length, 0, 'Starter reward uses a golden paw, not a fake coat photo');
  await advance(); assert.equal(finished[1], reward);
  assert.deepEqual(sounds, ['coatUnlock', 'coatUnlock', 'starterBonus'], 'Starter rewards play their dedicated sound');
  await React.act(async () => render());
  active = false; await React.act(async () => render());
  active = true; await React.act(async () => render());
  assert.equal(sounds.length, 3, 'Rerendering and resuming do not replay the starter sound');
  await React.act(async () => root.unmount());
  assert.equal(timers.size, 0);
  console.log('PASS: actual coat photos/names, 2.8-second coat / 1.8-second starter FIFO display, noninteractive card, stable question rerenders, background pause, and timer cleanup.');
})().catch(error => { console.error(error); process.exitCode = 1; });
