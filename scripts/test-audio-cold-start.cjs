const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
const flush = () => new Promise(resolve => setImmediate(resolve));
let now = 1000, readPreferences, activate, downloadTouch;
let active = false;
const players = [];
const ctx = vm.createContext({ console, require: x => x, Platform: { OS: 'android' }, setTimeout, clearTimeout,
  Date: { now: () => now },
  AsyncStorage: { getItem: () => new Promise(resolve => { readPreferences = resolve; }) },
  setAudioModeAsync: async () => {},
  setIsAudioActiveAsync: () => new Promise(resolve => { activate = () => { active = true; resolve(); }; }),
  Asset: { fromModule: uri => ({ uri, downloadAsync: () => uri.endsWith('/touch.mp3')
    ? new Promise(resolve => { downloadTouch = resolve; }) : Promise.resolve() }) },
  createAudioPlayer: () => {
    const listeners = new Set();
    const p = { isLoaded: false, currentTime: 0, currentStatus: { isLoaded: false }, plays: 0, seeks: 0,
      addListener: (_, fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
      emit(status) { [...listeners].forEach(fn => fn(status)); },
      replace({ uri }) { this.uri = uri; },
      pause() {}, remove() {}, release() {}, setPlaybackRate() {},
      async seekTo() {
        this.seeks++; this.currentTime = 0;
        this.isLoaded = false; this.currentStatus = { isLoaded: false, playbackState: 'buffering' };
      },
      play() {
        assert(active, 'First playback must wait for session activation');
        assert(this.uri, 'First playback must wait for source attachment');
        assert(this.isLoaded, 'Playback must wait for decoder readiness, including after a seek');
        assert(!this.muted && this.volume > 0, 'The first playback must be audible');
        this.plays++;
      },
      ready() { this.isLoaded = true; this.currentStatus = { isLoaded: true, playbackState: 'ready' }; this.emit(this.currentStatus); },
    };
    players.push(p); return p;
  },
});
vm.runInContext(code, ctx);
(async () => {
  const preparation = ctx.preloadTouchSound();
  const firstTap = ctx.playTouchSound();
  assert.equal(players.length, 0, 'Cold tap joins preference initialization');
  readPreferences(null);
  await flush();
  assert.equal(players.length, 0, 'Cold tap joins native audio activation');
  activate(); await flush();
  const touch = players.at(-1);
  assert.equal(touch.plays, 0);
  assert.equal(touch.uri, undefined, 'Download has not finished');
  downloadTouch(); await flush();
  assert(touch.uri.endsWith('/touch.mp3'));
  touch.emit({ isLoaded: true, playbackState: 'idle' }); await flush();
  assert.equal(touch.plays, 0, 'Transient loading-complete event is not decoder readiness');
  touch.ready();
  await Promise.all([preparation, firstTap]);
  assert.equal(touch.plays, 1, 'The original first tap plays without another user action');
  assert.equal(touch.seeks, 0, 'Do not pause/seek a freshly prepared cue');
  now += 200;
  const repeat = ctx.playTouchSound(); await flush();
  assert.equal(touch.seeks, 1);
  assert.equal(touch.plays, 1, 'An asynchronous native seek must settle before restarting');
  touch.ready(); await repeat;
  assert.equal(touch.plays, 2);
  ctx.shutdownAudio();
  console.log('PASS: cold first tap survives delayed preferences, activation, asset download, decoder readiness and subsequent seek buffering without muted playback');
})().catch(error => { console.error(error); process.exitCode = 1; });
