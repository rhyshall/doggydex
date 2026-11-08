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
  Svg: ({ children }) => React.createElement('svg', null, children), Path: props => React.createElement('path', props),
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



let focused = true;
let viewportHeight = 844, tooltipHeight = 150, tooltipStyle, tooltipMounts = 0;
const entranceAnimations = [];
const intervals = new Map(); let intervalId = 0;
const NativeView = React.forwardRef(function NativeView({ children, testID, pointerEvents, onLayout, style }, ref) {
  React.useImperativeHandle(ref, () => ({ measureInWindow: callback => callback(0, 0, 390, 844) }), []);
  React.useLayoutEffect(() => { if (testID === 'feature-tutorial-tooltip') onLayout?.({ nativeEvent: { layout: { height: 150 } } }); }, [testID, onLayout]);
  return React.createElement('div', { 'data-testid': testID, 'data-pointer-events': pointerEvents, 'data-opacity': rn.StyleSheet.flatten(style)?.opacity, 'data-layout': JSON.stringify(rn.StyleSheet.flatten(style)) }, children);
});
function TooltipScroll({ children, testID, style, onContentSizeChange }) {
  React.useEffect(() => { tooltipMounts++; }, []);
  tooltipStyle = rn.StyleSheet.flatten(style);
  React.useLayoutEffect(() => { onContentSizeChange?.(366, tooltipHeight); }, [onContentSizeChange]);
  return React.createElement('div', { 'data-testid': testID }, children);
}
const pulseTimings = []; let pulseStarts = 0, pulseStops = 0;
const pulseAnimated = {
  Value: class { setValue() {} interpolate() { return .6; } }, View: NativeView,
  timing: (_, options) => {
    pulseTimings.push(options);
    const animation = { started: false, stopped: false, start() {
      this.started = true;
      assert(document.querySelector('[data-testid="tutorial-instructions"]'), 'Entrance starts only with mounted native instructions');
    }, stop() { this.stopped = true; } };
    if (options.duration === 180) entranceAnimations.push(animation);
    return animation;
  }, sequence: value => value,
  loop: () => ({ start: () => pulseStarts++, stop: () => pulseStops++ }),
};
const bindings = { Animated: pulseAnimated, View: NativeView, ScrollView: TooltipScroll, DoggyDexTheme: { colors: {}, shadow: {} },
  useIsFocused: () => focused, useSafeAreaInsets: () => ({ top: 24, bottom: 16 }), useWindowDimensions: () => ({ width: 390, height: viewportHeight }),
  setInterval: fn => { intervals.set(++intervalId, fn); return intervalId; }, clearInterval: id => intervals.delete(id),
};
const { FeatureTutorial } = load('components/feature-tutorial.jsx', bindings, 'FeatureTutorial');
const root = createRoot(document.getElementById('root'));
const target = { current: null }, nextTarget = { current: null };
let stepIndex = 0, active = true, steps = [{ title: 'Match', body: 'Match the photo.', target }, { title: 'Next', body: 'Next step.', target: nextTarget }];
let quiz = false;
const render = () => React.act(async () => root.render(React.createElement(FeatureTutorial, { tour: { active, step: stepIndex }, steps, quiz })));
const tick = () => React.act(async () => { [...intervals.values()].forEach(fn => fn()); });
const overlay = () => document.querySelector('[data-testid="feature-tutorial-overlay"]');
async function run() {
  await render(); assert(!overlay(), 'Unmeasured target never mounts backdrop or tooltip');
  target.current = { measureInWindow: fn => fn(0, 0, 0, 0) }; await tick(); assert(!overlay());
  target.current = { measureInWindow: fn => fn(10, 300, 300, 80) }; await tick(); assert(overlay());
  let stale;
  target.current.measureInWindow = fn => { stale = fn; }; await tick();
  focused = false; await render(); assert(!overlay()); assert.equal(document.getElementById('root').children.length, 0, 'Blur fully unmounts tutorial, including measurement host');
  await React.act(async () => stale(10, 300, 300, 80)); assert(!overlay(), 'Late measurement cannot resurrect unfocused overlay');
  target.current.measureInWindow = fn => fn(10, 300, 300, 80);
  focused = true; await render(); assert(overlay(), 'Focused valid tutorial can resume');
  stepIndex = 1; await render(); assert(!overlay(), 'New step never reuses prior target rectangle');
  nextTarget.current = { measureInWindow: fn => fn(10, -300, 300, 80) }; await tick(); assert(!overlay(), 'Offscreen target cannot produce a top-safe-area highlight');
  nextTarget.current.measureInWindow = fn => fn(10, 250, NaN, 80); await tick(); assert(!overlay());
  nextTarget.current.measureInWindow = fn => fn(10, 250, 300, 80); await tick(); assert(overlay());
  for (const [screenHeight, y, targetHeight, copyHeight] of [[844, 200, 540, 150], [568, 160, 360, 220], [390, 130, 210, 280]]) {
    viewportHeight = screenHeight; tooltipHeight = copyHeight;
    nextTarget.current.measureInWindow = fn => fn(10, y, 300, targetHeight);
    await render(); await tick();
    assert(overlay());
    const tipBottom = tooltipStyle.top + Math.min(copyHeight, tooltipStyle.maxHeight);
    assert(tooltipStyle.top >= 24 && tipBottom <= screenHeight - 16, 'Tooltip stays inside safe areas');
    assert(tipBottom <= y - 4 || tooltipStyle.top >= y + targetHeight + 4, 'Large grid stays clear of tooltip, including small screens and large text');
    assert(tooltipStyle.maxHeight > 44, 'Scrollable instructions retain usable touch space');
  }
  quiz = true; reduced = true;
  steps = [
    { title: 'Match the Breed', body: 'Find the dog that matches this breed name.', target: nextTarget },
    { title: 'Find the Basset Hound!', body: 'Tap the photo that matches the breed above.', target: nextTarget, interactive: true },
    { title: 'Lives & Timer', body: 'Beat the timer.', target: nextTarget },
  ];
  for (const index of [0, 1, 2]) {
    stepIndex = index; await render(); await tick();
    assert.equal(document.querySelectorAll('[data-icon="pets"]').length, 3, 'Every quiz step has three paw indicators');
    assert.equal(document.body.textContent.includes('Skip tutorial'), stepIndex === 0, 'Skip appears only on the first step');
    assert(!document.body.textContent.includes('Tap a photo'));
    assert.equal(document.querySelector('[data-testid="tutorial-spotlight"]').getAttribute('data-pointer-events'), 'none', 'Spotlight never intercepts quiz touches');
    if (index === 1) {
      assert(document.body.textContent.includes('Find the Basset Hound!'));
      assert.equal(document.querySelectorAll('[role="button"]').length, 0, 'Answer step advances through the grid without a Skip button');
    }
    const bottom = tooltipStyle.top + Math.min(tooltipHeight, tooltipStyle.maxHeight);
    assert(bottom <= 126 || tooltipStyle.top >= 344, 'Floating card stays clear of answer grid');
  }
  quiz = false;
  for (const index of [0, 1, 2]) {
    stepIndex = index; await render(); await tick();
    assert.equal(document.body.textContent.includes('Skip'), index === 0, 'DoggyDex also offers Skip only on step one');
    assert(document.body.textContent.includes(String(index + 1) + ' / 3'));
  }
  stepIndex = 1;
  viewportHeight = 568; tooltipHeight = 100;
  steps[1] = { title: 'Start', body: "You're all set! Tap Play to begin your adventure!", target: nextTarget, interactive: true, completionPrompt: true };
  nextTarget.current = { measureInWindow: fn => fn(330, 30, 44, 44) };
  reduced = true; await render(); await tick();
  assert(overlay()); assert(document.querySelector('[data-testid="tutorial-play-halo"]'));
  assert.equal(pulseStarts, 0, 'Reduced motion uses a static halo');
  assert(!document.body.textContent.includes('Skip') && !document.body.textContent.includes('Tap a photo'), 'Completion bubble has no unrelated controls');
  assert(tooltipStyle.top >= 78 && tooltipStyle.left >= 12 && tooltipStyle.left + tooltipStyle.width <= 378, 'Bubble points from below Play and stays inside a small viewport');
  reduced = false; await render();
  assert.equal(pulseStarts, 1);
  assert(pulseTimings.every(t => t.duration === 1700 && t.useNativeDriver && t.isInteraction === false), 'Pulse runs off the JS render loop and never blocks interactions');
  reduced = true; await render(); assert.equal(pulseStops, 1, 'Enabling reduced motion stops the active pulse');
  reduced = false; await render();
  focused = false; await render(); assert.equal(pulseStops, 2, 'Leaving for quiz stops the pulse and removes overlay');
  assert(!overlay()); focused = true;
  nextTarget.current = null; await tick(); assert(!overlay(), 'Removed target removes both layers');
  quiz = true; reduced = false; viewportHeight = 844; tooltipHeight = 170;
  let delayedMeasurement;
  nextTarget.current = { measureInWindow: callback => { delayedMeasurement = callback; } };
  steps = [
    { title: 'Match the Breed', body: 'Find the named breed.', target: nextTarget },
    { title: 'Find the Tibetan Spaniel!', body: 'Tap the photo that matches the breed above.', target: nextTarget, interactive: true },
    { title: 'Lives & Timer', body: 'Watch your lives and time.', target: nextTarget },
  ];
  stepIndex = 1; await render(); await tick();
  assert(!overlay());
  assert.equal(entranceAnimations.length, 0, 'No invisible-view animation while target measurement is delayed');
  await React.act(async () => delayedMeasurement(32, 350, 326, 320));
  assert.equal(entranceAnimations.length, 1);
  assert(entranceAnimations[0].started);
  assert(document.body.textContent.includes('Find the Tibetan Spaniel!'));
  assert.equal(document.querySelector('[data-testid="tutorial-instructions"]').getAttribute('data-opacity'), null, 'Even an animation that never completes cannot hide the instructions');
  assert.equal(tooltipStyle.height, Math.min(tooltipHeight, tooltipStyle.maxHeight), 'Cream surface follows measured content height');
  const mountsBeforeStep = tooltipMounts;
  stepIndex = 2; await render(); await tick();
  assert(!overlay(), 'Old surface unmounts while the next target is unmeasured');
  assert(entranceAnimations[0].stopped, 'Unmount cancels only that card?s animation');
  await React.act(async () => delayedMeasurement(32, 100, 326, 70));
  assert.equal(tooltipMounts, mountsBeforeStep + 1, 'Each step gets a fresh scroll view and scroll position');
  assert.equal(entranceAnimations.length, 2);
  assert(document.body.textContent.includes('Lives & Timer'));
  reduced = true; await render();
  assert(entranceAnimations[1].stopped, 'Reduced motion interrupts safely without hiding content');
  assert(document.body.textContent.includes('Lives & Timer'));
  const frameTarget = { current: { measureInWindow: fn => fn(24, 90, 342, 600) } };
  steps[2] = { ...steps[2], frame: frameTarget, highlightRadius: 28, placement: 'below', icons: ['favorite', 'timer'] };
  for (const screenHeight of [568, 844]) {
    viewportHeight = screenHeight; tooltipHeight = 360;
    nextTarget.current = { measureInWindow: fn => fn(38, 102, 314, 74) };
    await render(); await tick();
    const highlight = JSON.parse(document.querySelector('[data-testid="tutorial-spotlight"]').getAttribute('data-layout'));
    assert.equal(highlight.left, 24, 'Highlight follows the outer quiz card, not the inset stats row');
    assert.equal(highlight.top, 90);
    assert.equal(highlight.width, 342);
    assert.equal(tooltipStyle.top, highlight.top + highlight.height + 10, 'Instruction card maintains 10px below the header');
    assert(tooltipStyle.top + tooltipStyle.height <= screenHeight - 16);
    const hole = document.querySelector('path');
    assert.equal(hole.getAttribute('fill-rule'), 'evenodd');
    assert(hole.getAttribute('d').includes('Q'), 'Dim layer has a genuinely rounded cutout');
    assert.equal(document.querySelectorAll('[data-icon="pets"]').length, 0);
    assert(document.querySelector('[data-icon="favorite"]'));
    assert(document.querySelector('[data-icon="timer"]'));
    assert(!document.body.textContent.includes('Skip tutorial'), 'Lives & Timer does not offer Skip');
    assert(document.body.textContent.includes('Lives & Timer'));
    assert.equal(document.querySelector('[data-testid="tutorial-instructions"]').getAttribute('data-opacity'), null);
  }
  steps = []; await render(); assert(!overlay()); assert.equal(intervals.size, 0, 'Invalid step also stops measurement');
  active = false; await render(); assert.equal(document.getElementById('root').children.length, 0);
  await React.act(async () => root.unmount());
  const { QuizCoachmarkBackdrop } = load('components/quiz-coachmark-backdrop.jsx', {
    Animated: { Value: class { setValue() {} }, View: NativeView, timing: () => ({ start() {}, stop() {} }) },
    BlurView: NativeView,
  }, 'QuizCoachmarkBackdrop');
  const backdropRoot = createRoot(document.getElementById('root'));
  await React.act(async () => backdropRoot.render(React.createElement(QuizCoachmarkBackdrop, { visible: true })));
  assert(document.getElementById('root').children.length > 0);
  await React.act(async () => backdropRoot.render(React.createElement(QuizCoachmarkBackdrop, { visible: false })));
  assert.equal(document.getElementById('root').children.length, 0, 'Backdrop unmounts even when animation completion never fires');
  await React.act(async () => backdropRoot.unmount());
  const { getQuizTutorialTip } = load('components/player-onboarding.jsx', { require: path => path, DoggyDexTheme: { colors: {}, shadow: {} }, FIRST_STREAK_MILESTONE: 5 }, 'getQuizTutorialTip');
  assert.equal(getQuizTutorialTip({ flag: 'unknown', anchorBottom: 80 }), null);
  for (const anchorBottom of [undefined, NaN, 0, -10, 900]) assert.equal(getQuizTutorialTip({ flag: 'hasSeenQuestionTutorial', anchorBottom, viewportHeight: 844 }), null);
  assert(getQuizTutorialTip({ flag: 'hasSeenQuestionTutorial', anchorBottom: 100, viewportHeight: 844 }));
  console.log('PASS: unmeasured/zero/offscreen/invalid targets, route blur, stale callbacks, step changes, removed targets and absent tips never leave an overlay or backdrop.');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
