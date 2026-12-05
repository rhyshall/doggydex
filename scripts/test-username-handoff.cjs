const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
global.window = dom.window;
global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const root = createRoot(document.getElementById('root'));
const auth = { currentUser: { uid: 'player' } };
const router = { replace: path => routes.push(path) };
const routes = [], authListeners = new Set(), frames = new Map(), animations = [];
const imageCallbacks = new Map();
let fontResolve, profileResolve, layoutCallbacks = [], nextFrame = 0, authReads = 0, reduced = false;
let readyErrors = 0, back, keyboardDismissals = 0;
const keyboardListeners = new Map();
const platform = process.argv[2] || 'web';
const keyboardShowEvent = platform === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const keyboardHideEvent = platform === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
let scrollProps, scrollEnds = 0, scrollResets = 0;
const KeyboardScroll = React.forwardRef(function KeyboardScroll(props, ref) {
  scrollProps = props;
  React.useImperativeHandle(ref, () => ({ scrollToEnd: () => scrollEnds++, scrollTo: () => scrollResets++ }), []);
  return React.createElement(View, props);
});
const flatten = style => Object.assign({}, ...(Array.isArray(style) ? style.flat(Infinity) : [style]).filter(Boolean));
function View({ children, style, onLayout, pointerEvents, accessibilityElementsHidden, animated }) {
  if (onLayout) layoutCallbacks.push(onLayout);
  const opacity = flatten(style).opacity;
  return React.createElement('div', {
    'data-opacity': typeof opacity === 'object' ? opacity.value : opacity,
    'data-events': pointerEvents, 'aria-hidden': accessibilityElementsHidden,
    'data-animated': animated,
  }, children);
}
function Image({ source, onDisplay, onError }) {
  imageCallbacks.set(source, { onDisplay, onError });
  return React.createElement('img', { src: source });
}
class Value {
  constructor(value) { this.value = value; }
  setValue(value) { this.value = value; }
  interpolate({ outputRange }) { return { value: outputRange[this.value ? 1 : 0] }; }
}
const common = {
  ...vm.runInNewContext(fs.readFileSync('lib/username-validation.js', 'utf8').replace(/export /g, '') + '\n({ getUsernameValidationError, INVALID_USERNAME_ERROR_CODE })'),
  React, ...React, console, auth, router, setTimeout, clearTimeout,
  require: path => path, DoggyDexTheme: { colors: {}, shadow: {} },
  View, ThemedView: View, KeyboardAvoidingView: View, ScrollView: KeyboardScroll,
  ThemedText: ({ children }) => React.createElement('span', null, children),
  Image, Feather: Object.assign(() => null, { font: {} }),
  ActivityIndicator: () => React.createElement('span', null, 'loading'),
  SplashTransition: () => React.createElement('span', null, 'Loading DoggyDex'),
  DoggyDexHeader: props => React.createElement(Image, { ...props, source: 'logo' }),
  TextInput: ({ value, editable, autoFocus, onChangeText }) => { common.changeUsername = onChangeText; return React.createElement('input', { value, readOnly: true, disabled: !editable, autoFocus, 'data-autofocus': String(autoFocus) }); },
  Pressable: ({ children, disabled, onPress }) => React.createElement('button', { disabled, onClick: onPress }, typeof children === 'function' ? children({}) : children),
  PlayerWelcome: ({ visible, username, onStart }) => visible ? React.createElement('section', { 'data-welcome': true }, `Welcome, ${username}!`, React.createElement('button', { onClick: onStart }, 'Start practice')) : null,
  initializeUserOnboarding: async () => ({ eligible: true }),
  shouldOfferGuidedTutorial: onboarding => !!onboarding?.eligible,
  claimUserTutorial: async () => true, playTouchSound() {}, startLobbyMusic() {},
  useRouter: () => router, useWindowDimensions: () => ({ width: 390, height: 844 }),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }), useReducedMotion: () => reduced,
  StyleSheet: { create: value => value, absoluteFillObject: {} }, Platform: { OS: platform, select: options => options[platform] ?? options.default },
  Font: { loadAsync: () => new Promise(resolve => { fontResolve = resolve; }) },
  Keyboard: { addListener: (name, fn) => { keyboardListeners.set(name, fn); return { remove: () => keyboardListeners.delete(name) }; }, dismiss: () => { keyboardDismissals++; } },
  BackHandler: { addEventListener: (_name, callback) => { back = callback; return { remove: () => { back = null; } }; } },
  onAuthStateChanged: (_auth, callback) => { authListeners.add(callback); callback(auth.currentUser); return () => authListeners.delete(callback); },
  requiresEmailVerification: user => !!user?.unverified,
  loadTrainerPathCatalog: async () => ({}),
  upsertUserProfile: async () => { authReads++; },
  getUserProfileUsername: () => { authReads++; return new Promise(resolve => { profileResolve = resolve; }); },
  hasUsername: value => Boolean(value), isUsernameAvailable: async () => true,
  setUserProfileUsername: async (_user, username) => username, updateProfile: () => new Promise(() => {}), USERNAME_TAKEN_ERROR_CODE: 'taken',
  requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
  cancelAnimationFrame: id => frames.delete(id),
  Easing: { inOut: value => value, cubic: 'cubic' },
  Animated: { Value, View: props => React.createElement(View, { ...props, animated: true }), timing: (value, options) => {
    let callback;
    const animation = { options, stopped: false,
      start: fn => { callback = fn; animations.push(animation); },
      stop: () => { animation.stopped = true; },
      finish: () => { value.setValue(options.toValue); callback?.({ finished: true }); },
    };
    return animation;
  } },
};
function load(file, bindings, name) {
  const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), { configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
      ImportDeclaration(p) { p.remove(); },
      ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
      ExportDefaultDeclaration(p) { p.replaceWith(p.node.declaration); },
    } })],
  });
  const context = vm.createContext({ ...common, ...bindings });
  vm.runInContext(code, context);
  return context[name];
}
const UsernameSetupScreen = load('components/username-setup-screen.jsx', {}, 'UsernameSetupScreen');
const UsernameSetupHandoff = load('components/username-setup-handoff.jsx', { UsernameSetupScreen }, 'UsernameSetupHandoff');
const onError = () => { readyErrors++; };
let requested = false, cancelled = false, session = 0;
const onCancel = () => { cancelled = true; };
const render = () => React.act(async () => root.render(React.createElement(UsernameSetupHandoff, {
  key: session, requested, preparedUserId: 'player', onError, onCancel,
}, React.createElement('span', null, 'Welcome, Trainer!'))));
const frame = () => React.act(async () => { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback()); });
const layout = () => React.act(async () => { const callbacks = layoutCallbacks; layoutCallbacks = []; callbacks.forEach(callback => callback({ nativeEvent: { layout: { height: 844 } } })); });
async function prepareImagesAndFont() {
  await React.act(async () => { imageCallbacks.forEach(callback => callback.onDisplay?.()); fontResolve(); });
  await layout();
  await frame(); await frame();
}
async function run() {
  await render();
  const input = document.querySelector('input');
  assert(input && input.disabled, 'The real destination is mounted but cannot focus while hidden');
  assert.equal(input.dataset.autofocus, 'false');
  assert.equal(authReads, 0, 'Welcome readiness avoids duplicate auth/profile reads');
  requested = true; await render();
  assert.equal(animations.length, 0, 'Early tap retains welcome until all prerequisites settle');
  await layout(); await frame(); await frame();
  assert.equal(animations.length, 0, 'Layout alone cannot reveal missing images/fonts');
  await prepareImagesAndFont();
  assert.equal(animations.length, 1, 'Exactly one transition animates both compositions');
  assert.equal(animations[0].options.duration, 250);
  assert(input.disabled, 'Input stays disabled during the animation');
  await React.act(async () => animations[0].finish());
  assert.equal(document.querySelector('input'), input, 'Completing the handoff never remounts the prepared form');
  assert(!input.disabled);
  assert(!document.body.textContent.includes('Welcome, Trainer!'));
  assert.notEqual(document.activeElement, input, 'No automatic keyboard focus');
  assert.deepEqual(routes, [], 'No navigation transition stacks on top of the crossfade');
  assert(keyboardDismissals > 0);
  await layout(); await frame(); await frame();
  assert.equal(animations.length, 1, 'Repeated layout notifications do not replay the transition');
  const restingContent = flatten(scrollProps.contentContainerStyle);
  await React.act(async () => keyboardListeners.get(keyboardShowEvent)({}));
  assert.equal(flatten(scrollProps.contentContainerStyle).minHeight, undefined, 'Keyboard layout releases the frozen full-screen height');
  assert.equal(flatten(scrollProps.contentContainerStyle).justifyContent, 'center', 'Typing composition is centered within the available viewport');
  assert.equal(flatten(scrollProps.contentContainerStyle).flexGrow, 1, 'Short content fills the available viewport for responsive centering');
  assert.equal(flatten(scrollProps.contentContainerStyle).paddingBottom, 24, 'Card retains 24px of clearance above the keyboard');
  assert.equal(flatten(scrollProps.contentContainerStyle).paddingTop, 24, 'Equal breathing room centers the composition below the safe area');
  await React.act(async () => scrollProps.onContentSizeChange());
  await layout();
  assert(scrollEnds >= 2, 'Content and viewport changes reveal the complete form');
  assert.equal(scrollProps.keyboardShouldPersistTaps, 'handled', 'Continue receives the first tap with the keyboard open');
  await React.act(async () => keyboardListeners.get(keyboardHideEvent)({}));
  assert.equal(flatten(scrollProps.contentContainerStyle).minHeight, restingContent.minHeight, 'Closing restores the resting layout');
  assert(scrollResets > 0, 'Closing resets the temporary scroll position');
  await React.act(async () => keyboardListeners.get(keyboardShowEvent)({}));
  for (const name of ['sexy bitch', 'b1tch', 'retarded', 'horny', 'skankretard', 'anal', 'swastika', 'White supremacist', 'b.i.t.c.h', 'bi\u200btch']) {
    await React.act(async () => common.changeUsername(name));
    assert.match(document.body.textContent, /This username contains inappropriate language\. Please choose another\./, name);
  }
  assert(document.querySelector('button').disabled, 'Inappropriate names cannot continue');
  await React.act(async () => common.changeUsername('GoldenPup'));
  await React.act(async () => new Promise(resolve => setTimeout(resolve, 280)));
  await React.act(async () => document.querySelector('button').click());
  assert.match(document.querySelector('[data-welcome]').textContent, /Welcome, GoldenPup!/);
  assert.deepEqual(routes, [], 'Username save greets the player without a detour through home loading');
  await React.act(async () => document.querySelector('[data-welcome] button').click());
  assert.equal(routes.at(-1), '/quiz?mode=tutorial');
  await React.act(async () => back()); assert(cancelled, 'Hardware Back can return to the welcome card');

  // Reduced motion also waits for readiness, then completes without motion.
  session++; reduced = true; animations.length = 0;
  await render(); await prepareImagesAndFont();
  assert.equal(animations[0].options.duration, 0);
  await React.act(async () => animations[0].finish());

  // An asset failure reports back to the still-visible welcome for retry.
  session++; reduced = false; animations.length = 0;
  await render();
  await React.act(async () => imageCallbacks.get('logo').onError());
  assert.equal(readyErrors, 1);
  assert.equal(animations.length, 0);

  // Direct routes still perform the auth check and don't show a partial form.
  await React.act(async () => root.render(React.createElement(UsernameSetupScreen)));
  await prepareImagesAndFont();
  assert(document.querySelector('input').disabled, 'Slow auth cannot reveal/enable a direct route');
  await React.act(async () => profileResolve(null));
  await frame(); await frame();
  assert(!document.querySelector('input').disabled);
  await React.act(async () => { auth.currentUser = null; for (const callback of authListeners) await callback(null); });
  assert.equal(routes.at(-1), '/quiz?mode=tutorial', 'Sign-out leaves navigation to the root guard without another route dispatch');
  assert(document.querySelector('input').disabled, 'Signed-out form cannot submit a username');
  await React.act(async () => root.unmount());
  assert.equal(frames.size, 0, 'Readiness frames are cancelled on unmount');
  dom.window.close();
  console.log('Username handoff passed: cold assets, slow auth, prepared identity, single 250ms transition, stable form, no autofocus, reduced motion, Back, errors and cleanup.');
}
run().catch(error => { console.error(error); process.exitCode = 1; root.unmount(); dom.window.close(); });
