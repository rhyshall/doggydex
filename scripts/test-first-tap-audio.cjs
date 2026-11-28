const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
const flush = () => new Promise(resolve => setImmediate(resolve));
let now = 1000;
const players = [];
function player() {
  const listeners = new Set();
  const p = { isLoaded: false, currentTime: 0, plays: 0, seeks: 0, silentPlays: 0, volume: 0.08,
    get muted() { return this.volume === 0; },
    set muted(value) { this.volume = value ? 0 : 1; },
    currentStatus: { isLoaded: false },
    addListener: (_, callback) => { listeners.add(callback); return { remove: () => listeners.delete(callback) }; },
    emit(status) { listeners.forEach(callback => callback(status)); },
    replace() {}, pause() {}, remove() {}, release() { this.released = true; }, setPlaybackRate() {},
    async seekTo() { this.seeks++; this.currentTime = 0; },
    play() {
      assert(this.isLoaded || this.currentStatus.isLoaded, 'Never play an idle decoder');
      if (this.muted) {
        this.silentPlays++;
        if (!this.holdWarmup) setImmediate(() => this.emit({ currentTime: 0.05, didJustFinish: true }));
        return;
      }
      assert.equal(this.silentPlays, 0, 'The original user action must be the first audible playback, never a muted warmup');
      this.plays++;
    },
  };
  players.push(p);
  return p;
}
const context = vm.createContext({ console, require: value => value, Platform: { OS: 'android' },
  Date: { now: () => now }, setTimeout, clearTimeout,
  Asset: { fromModule: uri => ({ uri, downloadAsync: async () => {} }) }, createAudioPlayer: player,
});
vm.runInContext(source, context);
vm.runInContext('initialized = true;', context);
async function readyAfterIdle(p, pending) {
  await flush();
  p.emit({ isLoaded: true, playbackState: 'idle' });
  await flush();
  assert.equal(p.plays, 0, 'Loading-complete event is not decoder readiness');
  p.isLoaded = true;
  p.emit({ isLoaded: true, playbackState: 'ready' });
  await pending;
  assert.equal(p.plays, 1, 'Original first tap is played once when ready');
}
(async () => {
  const touch = player();
  const unregister = context.registerTouchSoundPlayer(touch);
  await readyAfterIdle(touch, context.playTouchSound());
  now += 100;
  touch.isLoaded = false;
  touch.currentStatus.isLoaded = true; // Android STATE_ENDED
  await context.playTouchSound();
  assert.equal(touch.plays, 2);
  assert.equal(touch.seeks, 1, 'Only subsequent taps rewind completed audio');
  unregister();
  now += 100;
  const replacement = player();
  const unregisterReplacement = context.registerTouchSoundPlayer(replacement);
  await readyAfterIdle(replacement, context.playTouchSound());
  for (const cue of ['wrong', 'pageTurn']) {
    now += 200;
    const pending = context.playSoundEffect(cue);
    await flush();
    const effect = players.at(-1);
    await readyAfterIdle(effect, pending);
    now += 200;
    await context.playSoundEffect(cue);
    assert.equal(effect.plays, 2);
    assert.equal(effect.seeks, 1);
    effect.currentStatus = { isLoaded: true, didJustFinish: false };
    effect.emit({ didJustFinish: true });
    assert.equal(effect.released, undefined, 'Late ENDED snapshot must not release a newly restarted cue');
    effect.currentStatus.didJustFinish = true;
    effect.emit({ didJustFinish: true });
    assert.equal(effect.released, true, 'Actual completion still releases the player');
  }
  now += 100;
  unregisterReplacement();
  const preparing = context.preloadTouchSound();
  await flush();
  const preloaded = players.at(-1);
  const earlyTap = context.playTouchSound();
  await flush();
  assert.equal(preloaded.silentPlays, 0, 'Preparation loads data without playing silently');
  assert.equal(preloaded.plays, 0, 'Early tap waits for source readiness');
  preloaded.isLoaded = true;
  preloaded.emit({ isLoaded: true, playbackState: 'ready' });
  await Promise.all([preparing, earlyTap]);
  assert.equal(preloaded.plays, 1, 'First tap uses the player being prepared');
  assert.equal(preloaded.seeks, 0, 'First playback is not interrupted by an unnecessary rewind');
  now += 100;
  const cancelled = player();
  context.registerTouchSoundPlayer(cancelled);
  const pending = context.playTouchSound();
  await flush();
  vm.runInContext('preferences.touchSoundsEnabled = false;', context);
  cancelled.isLoaded = true;
  cancelled.emit({ isLoaded: true, playbackState: 'ready' });
  await pending;
  assert.equal(cancelled.plays, 0, 'Muting while loading cancels the pending first tap');
  console.log('PASS: first Android menu/quiz cues, idle-to-ready loading, repeated taps, player replacement and mute during loading.');
})().catch(error => { console.error(error); process.exitCode = 1; });
