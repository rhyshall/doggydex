const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
const flush = () => new Promise(resolve => setImmediate(resolve));
function boot(storage) {
  let now = 10000, timerId = 0;
  const timers = new Map(), players = [];
  const context = vm.createContext({
    console, __DEV__: false, require: name => name, Date: { now: () => now },
    setTimeout: (fn, delay) => { timers.set(++timerId, { fn, at: now + delay }); return timerId; },
    clearTimeout: id => timers.delete(id),
    AsyncStorage: { getItem: async () => storage.value, setItem: async (key, value) => { await flush(); storage.value = value; } },
    Platform: { OS: 'ios' }, Haptics: {},
    Asset: { fromModule: uri => ({ uri, downloadAsync: async () => {} }) },
    setAudioModeAsync: async () => {}, setIsAudioActiveAsync: async () => {},
    createAudioPlayer: () => {
      const player = {
        currentTime: 0, playing: false, isLoaded: true, seeks: [], listeners: new Set(),
        play() { this.playing = true; }, pause() { this.playing = false; },
        remove() {}, release() { this.playing = false; this.released = true; },
        replace(value) { this.source = value.uri; },
        async seekTo(value) { this.currentTime = value; this.seeks.push(value); }, setPlaybackRate() {},
        addListener(event, fn) { this.listeners.add(fn); return { remove: () => this.listeners.delete(fn) }; },
      };
      players.push(player); return player;
    },
  });
  vm.runInContext(source, context);
  return { context, players, async advance(ms) {
    for (let elapsed = 0; elapsed < ms; elapsed += 25) {
      now += 25;
      for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); }
      await flush();
    }
  } };
}
(async () => {
  for (const legacy of [true, false]) {
    const storage = { value: JSON.stringify({ gameMusicEnabled: legacy, soundEffectsEnabled: false }) };
    const { context } = boot(storage);
    await context.initializeAudio();
    assert.equal(context.getAudioPreferences().lobbyMusicEnabled, legacy);
    assert.equal(context.getAudioPreferences().quizMusicEnabled, legacy);
    assert.equal(context.getAudioPreferences().soundEffectsEnabled, false);
    assert.equal(JSON.parse(storage.value).quizMusicEnabled, legacy, 'Migration persisted');
    context.shutdownAudio();
  }
  const explicit = boot({ value: JSON.stringify({ gameMusicEnabled: false, lobbyMusicEnabled: true, quizMusicEnabled: false }) });
  await explicit.context.initializeAudio();
  assert.equal(explicit.context.getAudioPreferences().lobbyMusicEnabled, true, 'Explicit preference wins over legacy');
  explicit.context.shutdownAudio();
  const storage = { value: null };
  const { context: c, players, advance } = boot(storage);
  await c.initializeAudio();
  assert(c.getAudioPreferences().lobbyMusicEnabled && c.getAudioPreferences().quizMusicEnabled);
  await c.startLobbyMusic(); await advance(1000);
  const lobby = players.find(p => p.source?.includes('lobby_'));
  const quiz = players.find(p => p.source?.includes('quiz_'));
  lobby.currentTime = 23;
  const mute = c.setLobbyMusicEnabled(false);
  assert(!lobby.playing && lobby.volume === 0, 'Mute is immediate before persistence');
  await mute;
  await c.startQuizMusic(); await advance(700);
  assert(quiz.playing && !lobby.playing, 'Muted lobby does not mute quiz');
  quiz.currentTime = 8;
  const count = players.length;
  await c.setQuizMusicEnabled(false); assert(!quiz.playing);
  await c.setLobbyMusicEnabled(true); assert(!lobby.playing, 'Enabling lobby inside quiz cannot start it');
  await c.setQuizMusicEnabled(true); assert(quiz.playing);
  assert.equal(quiz.currentTime, 8); assert.equal(quiz.seeks.length, 0);
  assert.equal(players.length, count, 'Toggles reuse existing players');
  await c.setQuizMusicEnabled(false);
  await c.stopQuizMusic(); await advance(700);
  assert(lobby.playing && !quiz.playing, 'Muted quiz does not mute returning lobby');
  assert.equal(lobby.currentTime, 23);
  await c.startQuizMusic(); await advance(700);
  assert(!lobby.playing && !quiz.playing, 'Entering muted quiz still finishes outgoing lobby fade');
  await c.setLobbyMusicEnabled(false);
  await c.playSoundEffect('countdownTick');
  assert(players.at(-1).playing, 'Music mutes leave countdown effects enabled');
  await c.setQuizMusicEnabled(true);
  await c.stopQuizMusic(); await advance(700);
  assert(!lobby.playing && !quiz.playing, 'Returning to muted lobby finishes outgoing quiz fade');
  await Promise.all([c.setLobbyMusicEnabled(true), c.setQuizMusicEnabled(false), c.setLobbyMusicEnabled(false), c.setLobbyMusicEnabled(true)]);
  assert.equal(JSON.parse(storage.value).lobbyMusicEnabled, true);
  assert.equal(JSON.parse(storage.value).quizMusicEnabled, false);
  c.shutdownAudio();
  const restarted = boot(storage);
  await restarted.context.initializeAudio();
  assert.equal(restarted.context.getAudioPreferences().lobbyMusicEnabled, true);
  assert.equal(restarted.context.getAudioPreferences().quizMusicEnabled, false);
  restarted.context.shutdownAudio();
  console.log('PASS: independent mute, immediate playback changes, legacy migration, restart persistence, rapid writes, position preservation, muted transitions and countdown isolation');
})().catch(error => { console.error(error); process.exitCode = 1; });
