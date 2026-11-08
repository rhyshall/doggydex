const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let now = 0, id = 0;
const timers = new Map(), players = [];
const context = vm.createContext({
  console, __DEV__: false, require: name => name,
  Date: { now: () => now },
  setTimeout: (fn, delay) => { timers.set(++id, { fn, at: now + delay }); return id; },
  clearTimeout: key => timers.delete(key),
  AsyncStorage: { getItem: async () => null, setItem: async () => {} },
  Asset: { fromModule: uri => ({ uri, downloadAsync: async () => {} }) },
  Platform: { OS: 'android' }, Haptics: {},
  setAudioModeAsync: async () => {}, setIsAudioActiveAsync: async () => {},
  createAudioPlayer: () => {
    const player = {
      playing: false, currentTime: 0, isLoaded: true, listeners: new Set(),
      play() { assert(!this.released); this.playing = true; },
      pause() { this.playing = false; },
      // Native disposal can emit another status before release finishes, and
      // release need not stop the decoder synchronously.
      remove() { context.syncMusicPlayback(); }, release() { this.released = true; },
      replace(source) { this.source = source.uri; [...this.listeners].forEach(fn => fn({ isLoaded: true })); },
      async seekTo(position) { this.currentTime = position; },
      setPlaybackRate() {},
      addListener(event, fn) { this.listeners.add(fn); return { remove: () => this.listeners.delete(fn) }; },
      finish() { this.playing = false; [...this.listeners].forEach(fn => fn({ isLoaded: true, didJustFinish: true })); },
    };
    players.push(player); return player;
  },
});
vm.runInContext(fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''), context);
const flush = () => new Promise(resolve => setImmediate(resolve));
async function advance(ms) {
  for (let remaining = ms; remaining > 0; remaining -= 25) {
    now += Math.min(25, remaining);
    for (const [key, timer] of [...timers]) if (timer.at <= now) { timers.delete(key); timer.fn(); }
    await flush();
  }
}
const lobbyVolume = .17;
const quizVolume = .32 * 1.05;
const lobby = () => players.findLast(p => !p.released && p.source?.includes('lobby_'));
const quiz = () => players.findLast(p => !p.released && p.source?.includes('quiz_'));
(async () => {
  await context.initializeAudio(); await flush();
  assert(players.every(p => !p.playing), 'Authentication initialization is silent');
  await context.startLobbyMusic(); await flush();
  assert(lobby().source.includes('melody_one'));
  assert.equal(lobby().volume, 0);
  await advance(500); assert(lobby().volume > 0 && lobby().volume < lobbyVolume);
  await advance(500); assert.equal(lobby().volume, lobbyVolume);
  context.duckMusic(300);
  assert.equal(lobby().volume, .14 * (.17 / .32), 'Lobby rewards duck music while retaining the lobby trim');
  await advance(425);
  assert.equal(lobby().volume, lobbyVolume, 'Duck recovery retains the lobby trim');
  const first = lobby(), stale = [...first.listeners][0];
  await context.startLobbyMusic(); assert.equal(lobby(), first, 'Navigation does not recreate lobby');
  first.finish(); await flush();
  assert(lobby().source.includes('melody_two')); const second = lobby();
  stale({ isLoaded: true, didJustFinish: true }); assert.equal(lobby(), second);
  assert.equal(first.listeners.size, 0);
  assert(!first.playing, 'Retired melody cannot restart during native disposal');
  assert.equal(first.volume, 0, 'Retired melody is silenced before release');
  assert.equal(players.filter(player => player.playing).length, 1, 'Only the new melody plays after handoff');
  assert.equal(second.volume, lobbyVolume, 'Both normalized lobby tracks use the same trim');
  second.currentTime = 42;
  await context.startQuizMusic(); await advance(350);
  assert(second.playing && quiz().playing, 'Both tracks play only during crossfade');
  assert(second.volume > 0 && second.volume < lobbyVolume);
  assert(Math.abs(second.volume - lobbyVolume / 2) < 1e-9);
  assert(Math.abs(quiz().volume - quizVolume / 2) < 1e-9);
  assert(second.volume + quiz().volume <= quizVolume, 'Crossfade remains below full quiz gain');
  await advance(350); assert(!second.playing && quiz().playing);
  second.currentTime = 42.7;
  await context.stopQuizMusic(); assert.equal(second.currentTime, 42);
  await advance(700); assert(second.playing && !quiz().playing);
  assert.equal(second.volume, lobbyVolume, 'Returning from quiz retains the reduced volume');
  await context.setAudioAppActive(false); assert(!second.playing);
  await context.setAudioAppActive(true); assert.equal(lobby(), second); assert(second.playing);
  await context.setLobbyMusicEnabled(false); assert(!second.playing);
  await context.setLobbyMusicEnabled(true); assert(second.playing);
  assert.equal(second.volume, lobbyVolume, 'Unmuting retains the reduced volume');
  context.setMusicSuppressed(true); assert(!second.playing);
  context.setMusicSuppressed(false); assert(second.playing);
  second.finish(); await flush(); assert(lobby().source.includes('melody_one'));
  lobby().currentTime = 19;
  context.shutdownAudio({ preserveMusicRequest: true });
  await context.initializeAudio(); await flush(); await advance(700);
  assert.equal(lobby().currentTime, 19, 'Provider remount restores lobby position');
  assert(lobby().playing && lobby().volume === lobbyVolume);
  quiz().isLoaded = false;
  await context.startQuizMusic(); await advance(1000);
  assert.equal(lobby().volume, lobbyVolume, 'Lobby stays audible until quiz audio loads');
  quiz().isLoaded = true;
  await advance(350);
  await context.setQuizMusicEnabled(false);
  assert.equal(quiz().volume, 0);
  await advance(1000); assert.equal(quiz().volume, 0, 'Quiz remains muted while transition completes');
  await context.setQuizMusicEnabled(true); await advance(350);
  for (const name of ['discovery', 'breedComplete', 'levelUp', 'tierUnlock', 'rankUp']) {
    await context.playSoundEffect(name);
    await advance(75);
    assert(quiz().volume > .1 && quiz().volume < quizVolume, `${name} fades music down`);
    await advance(100);
    assert(Math.abs(quiz().volume - .1) < 1e-9, `${name} reaches 0.1`);
    await advance(3500);
    assert.equal(quiz().volume, quizVolume, `${name} restores normal music`);
  }
  await context.playSoundEffect('breedComplete'); await advance(200);
  await context.playSoundEffect('discovery'); await advance(1500);
  assert(Math.abs(quiz().volume - .1) < 1e-9, 'Short overlapping reward cannot end the longer duck');
  await advance(1500);
  assert.equal(quiz().volume, quizVolume);
  players.filter(p => !p.released && p.source?.includes('/sfx/')).forEach(p => p.finish());
  await context.stopQuizMusic(); await advance(700);
  context.resetMusicSession(); await advance(350);
  await context.startLobbyMusic(); await flush(); await advance(1000);
  assert(lobby().source.includes('melody_one')); assert.equal(lobby().currentTime, 0);
  assert.equal(players.filter(p => p.playing).length, 1);
  context.resetMusicSession(); await advance(700);
  assert(players.every(p => !p.playing));
  assert.equal(lobby(), undefined);
  context.shutdownAudio(); assert.equal(timers.size, 0);
  console.log('PASS: lobby fade, alternation, stale completion, navigation, quiz resume, background, toggle, auth suppression and logout races');
})().catch(error => { console.error(error); process.exitCode = 1; });
