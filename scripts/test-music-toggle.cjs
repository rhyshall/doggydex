const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');
const prefs = { lobbyMusicEnabled: true, quizMusicEnabled: true };
let listener;
const effects = [];
const calls = [];
const { code } = babel.transformSync(fs.readFileSync('components/music-toggle.jsx', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-react-jsx', () => ({ visitor: {
    ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); },
  } })],
});
const buttonStyle = { width: 48, height: 48, borderRadius: 24 };
const context = vm.createContext({
  console, React: { createElement: (type, props, ...children) => ({ type, props, children }) },
  Pressable: 'Pressable', MaterialIcons: 'Icon',
  useState: initial => [initial(), () => {}], useEffect: fn => effects.push(fn),
  quizStyles: { mobileTopBackButton: buttonStyle, mobileTopBackButtonPressed: { opacity: .8 } },
  getAudioPreferences: () => ({ ...prefs }), initializeAudio: async () => {},
  subscribeToAudioPreferences: fn => { listener = fn; return () => { listener = null; }; },
  setLobbyMusicEnabled: async enabled => { prefs.lobbyMusicEnabled = enabled; calls.push('lobby'); },
  setQuizMusicEnabled: async enabled => { prefs.quizMusicEnabled = enabled; calls.push('quiz'); },
});
vm.runInContext(code, context);
(async () => {
  let button = context.MusicToggle({ category: 'quiz' });
  assert.equal(button.props.accessibilityLabel, 'Mute quiz music');
  assert.equal(button.children[0].props.name, 'music-note');
  assert.equal(button.children[0].props.size, 24);
  assert.equal(button.props.style({ pressed: false })[0], buttonStyle);
  const cleanup = effects[0]();
  assert(listener, 'Mounted toggle subscribes to preference changes');
  button.props.onPress();
  assert.equal(prefs.quizMusicEnabled, false);
  assert.equal(prefs.lobbyMusicEnabled, true);
  button.props.onPress();
  assert.equal(prefs.quizMusicEnabled, true, 'Rapid taps read current preference');
  button.props.onPress();
  button = context.MusicToggle({ category: 'quiz' });
  assert.equal(button.props.accessibilityLabel, 'Unmute quiz music');
  assert.equal(button.props.accessibilityState.checked, false);
  assert.equal(button.children[0].props.name, 'music-off');
  context.MusicToggle({ category: 'lobby' }).props.onPress();
  assert.equal(prefs.lobbyMusicEnabled, false);
  assert.equal(prefs.quizMusicEnabled, false);
  assert.deepEqual(calls, ['quiz', 'quiz', 'quiz', 'lobby']);
  cleanup(); assert.equal(listener, null);
  await Promise.resolve();
  const quiz = fs.readFileSync('app/quiz.js', 'utf8');
  assert.match(quiz, /name="arrow-back"[\s\S]*?<MusicToggle category="quiz"[\s\S]*?mobileQuizCard/);
  assert.equal((quiz.match(/<MusicToggle category="quiz"/g) || []).length, 2, 'Native and web render paths expose quiz control');
  assert.doesNotMatch(fs.readFileSync('app/(tabs)/index.jsx', 'utf8'), /MusicToggle/, 'Home has no music button');
  const settings = fs.readFileSync('app/settings.jsx', 'utf8');
  assert.match(settings, /value=\{audioPreferences.lobbyMusicEnabled\}/);
  console.log('PASS: music control icons, accessible state, matching button style, category isolation, rapid taps, subscription cleanup and screen wiring');
})().catch(error => { console.error(error); process.exitCode = 1; });
