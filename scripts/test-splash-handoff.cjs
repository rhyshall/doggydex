const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window = dom.window;
global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const h = React.createElement;
let reducedMotion = false;
let viewport = { height: 844, width: 390 };
let insets = { bottom: 34, left: 0, right: 0 };
const animations = [];
let nextFrame = 0;
const frames = new Map();
const paint = async () => React.act(async () => {
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach(callback => callback());
});
let imageMounts = 0, dotStarts = 0;
const navigationContext = React.createContext(null);
const block = ({ children, style }) => {
  const resolved = Object.assign({}, ...(Array.isArray(style) ? style : [style]).filter(Boolean));
  return h('div', {
    'data-caption-slot': resolved.height === 58 ? 'true' : undefined,
    'data-footer': resolved.gap === 14 ? JSON.stringify(resolved) : undefined,
    'data-dots': resolved.gap === 10 ? 'true' : undefined,
  }, children);
};
const context = vm.createContext({
  React, ...React, require: () => 'splash.png',
  requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
  cancelAnimationFrame: id => frames.delete(id),
  NavigationContext: navigationContext,
  useReducedMotion: () => reducedMotion,
  useSafeAreaInsets: () => insets,
  useWindowDimensions: () => viewport,
  View: block, Text: block, Image: () => {
    React.useEffect(() => { imageMounts++; }, []);
    return h('img', { 'data-splash-artwork': true });
  },
  StyleSheet: { create: x => x, absoluteFillObject: {} },
  Animated: {
    Value: class { constructor(value) { this.value = value; } setValue(value) { this.value = value; } interpolate() { return 1; } },
    View: block,
    timing: (_, options) => {
      const animation = { options, start(callback) { this.callback = callback; }, stop() { this.stopped = true; } };
      animations.push(animation); return animation;
    },
    sequence: x => x, stagger: (_, x) => x, loop: () => ({ start() { dotStarts++; }, stop() {} }),
  },
});
const { code } = require('@babel/core').transformSync(fs.readFileSync('components/splash-transition.jsx', 'utf8'), {
  configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
vm.runInContext(code, context);
const root = createRoot(document.getElementById('root'));
const render = visible => root.render(h(context.SplashHandoff, { visible, message: 'Loading your collection…' }));
const fade = () => animations.findLast(a => a.options.toValue === 0 && [220, 0].includes(a.options.duration));
(async () => {
  await React.act(async () => render(true));
  assert.match(document.body.textContent, /Loading your collection/);
  await React.act(async () => render(false));
  const firstFade = fade();
  assert.equal(firstFade.options.duration, 220);
  assert.match(document.body.textContent, /Loading your collection/, 'Keep branding through the reveal');
  await React.act(async () => render(true));
  assert.equal(firstFade.stopped, true, 'New loading work cancels an unfinished reveal');
  await React.act(async () => firstFade.callback({ finished: false }));
  assert.match(document.body.textContent, /Loading your collection/);
  await React.act(async () => render(false));
  await React.act(async () => fade().callback({ finished: true }));
  assert.equal(document.body.textContent, '');
  await React.act(async () => root.render(h(context.SplashTransition, { loading: false })));
  assert.equal(document.body.textContent, 'Exploring the world, one breed at a time.');
  await React.act(async () => root.render(h(context.SplashTransition, { loading: true })));
  assert.equal(document.body.textContent, 'Getting DoggyDex ready...');
  await React.act(async () => root.render(h(context.SplashTransition, { loading: false })));
  assert.equal(document.body.textContent, 'Exploring the world, one breed at a time.');
  const captionSlot = document.querySelector('[data-caption-slot]');
  const dots = document.querySelector('[data-dots]');
  for (const [width, height, bottom, side] of [[320, 568, 0, 0], [390, 844, 34, 0], [1024, 1366, 20, 24]]) {
    viewport = { width, height }; insets = { bottom, left: side, right: side };
    await React.act(async () => root.render(h(context.SplashTransition, { loading: true })));
    assert.equal(document.querySelector('[data-caption-slot]'), captionSlot, 'Caption swaps without remounting or moving its slot');
    assert.equal(document.querySelector('[data-dots]'), dots, 'Dots remain mounted across text changes');
    assert.equal(dots.children.length, 3);
    const footer = JSON.parse(document.querySelector('[data-footer]').dataset.footer);
    assert(footer.bottom >= bottom + 12);
    assert.equal(footer.left, side + 24); assert.equal(footer.right, side + 24);
    assert.equal(document.body.textContent, 'Getting DoggyDex ready...');
  }
  reducedMotion = true;
  await React.act(async () => render(true));
  await React.act(async () => render(false));
  assert.equal(fade().options.duration, 0);
  await React.act(async () => fade().callback({ finished: true }));
  await React.act(async () => root.unmount());
  imageMounts = 0; dotStarts = 0; reducedMotion = false;
  const sharedRoot = createRoot(document.getElementById('root'));
  const stage = (key, message) => sharedRoot.render(h(context.SplashProvider, null,
    h('div', { key }, h(context.SplashTransition, { message }))));
  await React.act(async () => stage('account', 'Checking your account…'));
  const artwork = document.querySelector('[data-splash-artwork]');
  const persistentDots = document.querySelector('[data-dots]');
  for (const [key, message] of [['config', 'Preparing your trainer journey…'], ['auth', 'Signing you in…'], ['home', 'Loading your collection…'], ['quiz', 'Preparing your quiz…']]) {
    await React.act(async () => stage(key, message));
    assert.equal(document.body.textContent, message);
    assert.equal(document.querySelector('[data-splash-artwork]'), artwork, 'Gate/route replacement preserves the native image host');
    assert.equal(document.querySelector('[data-dots]'), persistentDots);
  }
  assert.equal(imageMounts, 1); assert.equal(dotStarts, 1, 'Caption handoffs must not restart dot animation');
  await React.act(async () => sharedRoot.render(h(context.SplashProvider, null, h('div', null, 'Ready'))));
  assert.equal(document.querySelector('[data-splash-artwork]'), artwork, 'Keep the decoded artwork mounted between loading sessions');
  const beforeHandoff = animations.length;
  await paint();
  await React.act(async () => stage('home', 'Loading your collection…'));
  await paint();
  assert(!animations.slice(beforeHandoff).some(a => a.options.toValue === 0 && a.options.duration === 220), 'A destination request arriving after the outgoing route unmounts must cancel the reveal before it starts');
  assert.equal(dotStarts, 1, 'A delayed route handoff keeps dots running continuously');
  await React.act(async () => sharedRoot.render(h(context.SplashProvider, null, h('div', null, 'Ready'))));
  await paint();
  await paint();
  await React.act(async () => fade().callback({ finished: true }));
  let focused = true;
  const listeners = {};
  const navigation = { isFocused: () => focused, addListener: (event, callback) => { listeners[event] = callback; return () => { delete listeners[event]; }; } };
  await React.act(async () => sharedRoot.render(h(context.SplashProvider, null,
    h(navigationContext.Provider, { value: navigation }, h(context.SplashHandoff, { visible: true, message: 'Preparing your quiz…' })))));
  focused = false;
  const beforeBlur = animations.length;
  await React.act(async () => listeners.blur());
  assert(!animations.slice(beforeBlur).some(a => a.options.toValue === 0), 'Blur does not reveal an intermediate route frame');
  await paint();
  await paint();
  assert(animations.slice(beforeBlur).some(a => a.options.toValue === 0), 'Offscreen routes release their loading request');
  assert.equal(imageMounts, 1); assert.equal(dotStarts, 2, 'Dots resume only for a new loading session, not for caption changes');
  await React.act(async () => sharedRoot.unmount());
  assert.equal(frames.size, 0, 'Unmount cancels pending handoff frames');
  console.log('Branded loading: ready-state reveal, interrupted fade, cleanup and reduced motion passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
