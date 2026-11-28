const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const babel = require('@babel/core');

// Exercise modal presentation across rerenders, save retries and foregrounding.
const refs = []; let cursor = 0, plays = 0, finishes = 0, reduced = false;
const animations = [];
const { code } = babel.transformSync(fs.readFileSync('components/not-here-introduction.jsx', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [() => ({ visitor: { ImportDeclaration(p) { p.remove(); }, ExportNamedDeclaration(p) { p.replaceWith(p.node.declaration); } } }), ['@babel/plugin-transform-react-jsx', { runtime: 'classic' }]],
});
const ui = vm.createContext({
  React: { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) },
  useRef: initial => refs[cursor++] ||= { current: initial }, useCallback: fn => fn, useEffect: () => {},
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), useReducedMotion: () => reduced,
  Animated: { View: 'AnimatedView', Value: class { interpolate() { return 1; } }, timing: (_, options) => { animations.push(options); return { start() {}, stop() {} }; } },
  StyleSheet: { create: x => x }, DoggyDexTheme: { colors: {}, shadow: {} }, quizStyles: {},
  SFX: { NOT_HERE_UNLOCK: 'notHereUnlock' }, playSoundEffect: name => { assert.equal(name, 'notHereUnlock'); plays++; },
  ...Object.fromEntries(['Modal', 'Pressable', 'ScrollView', 'View', 'MaterialIcons', 'ThemedText', 'EyeOff'].map(x => [x, x])),
});
vm.runInContext(code, ui);
const render = (visible, error = null) => { cursor = 0; return ui.NotHereIntroduction({ visible, tour: { error, busy: false, finish: () => finishes++ } }); };
assert.equal(render(false), null); assert.equal(plays, 0);
let modal = render(true); assert.equal(plays, 0, 'Do not play until modal is actually shown');
modal.props.onShow(); assert.equal(plays, 1); assert.equal(animations.at(-1).duration, 280);
modal.props.onRequestClose(); assert.equal(finishes, 0, 'Back does not dismiss the tutorial');
render(true, 'Please retry').props.onShow(); render(false); render(true).props.onShow();
assert.equal(plays, 1, 'One sound across rerenders, retry and foreground resume');
reduced = true; render(true).props.onShow(); assert.equal(animations.at(-1).duration, 0);
function find(node, type) { if (!node || typeof node !== 'object') return; if (node.type === type) return node; return node.children?.map(child => find(child, type)).find(Boolean); }
find(modal, 'Pressable').props.onPress(); assert.equal(finishes, 1);

// Exercise the actual audio manager with a loaded native player and fake clock.
let now = 1000; const timers = new Map(); let timerId = 0; const players = [];
const audio = vm.createContext({ console, require: x => x, Platform: { OS: 'android' },
  AsyncStorage: { setItem: async () => {} },
  Date: { now: () => now }, setTimeout: fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id),
  Asset: { fromModule: uri => ({ uri, downloadAsync: async () => {} }) },
  createAudioPlayer: () => {
    const listeners = new Set();
    const player = { isLoaded: true, currentTime: 0, plays: 0,
      addListener: (_, fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
      emit: status => [...listeners].forEach(fn => fn(status)), replace() {}, pause() {}, remove() {},
      seekTo: async seconds => { player.seekPosition = seconds; }, setPlaybackRate(rate) { this.rate = rate; }, play() { this.plays++; },
    }; players.push(player); return player;
  },
});
vm.runInContext(fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), audio);
vm.runInContext('initialized = true;', audio);
(async () => {
  await Promise.all([audio.preloadNotHereSound(), audio.preloadNotHereSound()]);
  assert.equal(players.length, 1); assert.equal(players[0].plays, 0, 'Preload is silent');
  await audio.playSoundEffect('notHereUnlock');
  assert.equal(players.length, 1, 'Playback reuses preloaded source'); assert.equal(players[0].plays, 1); assert.equal(players[0].rate, 1);
  assert.equal(players[0].seekPosition, 0.6, 'First Not Here playback skips 600 ms');
  assert.equal(vm.runInContext('rewardMusicPlayers.get(sfxPlayers[SFX.NOT_HERE_UNLOCK])', audio), 0.35);
  players[0].emit({ didJustFinish: true });
  now += 200; for (const [id, fn] of [...timers]) { timers.delete(id); fn(); }
  const dip = vm.runInContext('rewardMusicPlayers.get(sfxPlayers[SFX.NOT_HERE_UNLOCK])', audio);
  assert(dip > 0.35 && dip < 1, 'Restore music gradually after audio ends');
  now += 250; for (const [id, fn] of [...timers]) { timers.delete(id); fn(); }
  assert.equal(vm.runInContext('rewardMusicPlayers.size', audio), 0);
  await audio.playSoundEffect('notHereUnlock'); assert.equal(players[0].plays, 2);
  assert.equal(players[0].seekPosition, 0.6, 'Replayed Not Here cue retains the 600 ms offset');
  await audio.setSoundEffectsEnabled(false);
  now += 450; for (const [id, fn] of [...timers]) { timers.delete(id); fn(); }
  assert.equal(vm.runInContext('rewardMusicPlayers.size', audio), 0, 'Muting mid-clip releases the music dip');
  await audio.playSoundEffect('notHereUnlock'); assert.equal(players[0].plays, 2);
  vm.runInContext('preferences.soundEffectsEnabled = true; appIsActive = false;', audio);
  await audio.playSoundEffect('notHereUnlock'); assert.equal(players[0].plays, 2);
  vm.runInContext('preferences.quizMusicEnabled = false; musicPlayer = { mixGain: 1 }; applyMusicVolume(musicPlayer);', audio);
  assert.equal(vm.runInContext('musicPlayer.volume', audio), 0, 'Music preference remains authoritative');
  vm.runInContext('appIsActive = true;', audio);
  await Promise.all([audio.preloadStreakSound(), audio.preloadStreakSound()]);
  const streak = players.at(-1);
  const playerCount = players.length;
  assert.equal(streak.plays, 0, 'Streak preload is silent');
  await audio.playSoundEffect('streak');
  assert.equal(streak.plays, 1);
  assert.equal(players.length, playerCount, 'First streak uses the preloaded player');
  streak.emit({ didJustFinish: true });
  await Promise.resolve();
  now += 500;
  await audio.playSoundEffect('streak');
  assert.equal(streak.plays, 2);
  assert.equal(players.length, playerCount, 'Later streaks retain the prepared source');
  vm.runInContext('preferences.soundEffectsEnabled = false;', audio);
  now += 500;
  await audio.playSoundEffect('streak');
  assert.equal(streak.plays, 2, 'Streak respects mute');
  console.log('PASS: shown-event audio, silent preload reuse, one-shot presentation, reduced motion, explicit acknowledgement, music dip/restoration and preferences.');
})().catch(error => { console.error(error); process.exitCode = 1; });
