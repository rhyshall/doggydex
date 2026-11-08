const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
assert.match(fs.readFileSync('components/audio-provider.jsx', 'utf8'), /downloadFirst: true/, 'Hook-owned touch player prepares a local asset too');
const source = fs.readFileSync('lib/audio-manager.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
const players = [];
let nativeMode = null;
let holdNextSeek = false, finishSeek;
let rejectMode = false;
let nativeActive = false;
let releaseActivation;
let blockActivation = false;
const context = vm.createContext({
  console, setTimeout, clearTimeout, __DEV__: false, require: name => name,
  AsyncStorage: { getItem: async () => null, setItem: async () => {} },
  Asset: { fromModule: uri => ({ uri, localUri: uri, downloadAsync: async () => {} }) },
  Platform: { OS: process.env.TEST_AUDIO_PLATFORM || 'ios' }, Haptics: {},
  setAudioModeAsync: async mode => { nativeMode = mode; if (rejectMode) throw new Error('Mode temporarily unavailable'); },
  setIsAudioActiveAsync: async active => {
    nativeActive = active;
    if (blockActivation) await new Promise(resolve => { releaseActivation = resolve; });
  },
  createAudioPlayer: (_source, options) => {
    assert.equal(options.downloadFirst, false, 'Manager owns cancellable asset preparation');
    const player = { playing: false, play() { this.playing = true; }, pause() { this.playing = false; },
      // Match Android: remove only unregisters; release frees native resources.
      remove() { this.unregistered = true; },
      release() { this.playing = false; this.released = true; },
      listeners: new Set(),
      addListener(event, listener) { this.listeners.add(listener); return { remove: () => this.listeners.delete(listener) }; },
      finish() { this.playing = false; [...this.listeners].forEach(listener => listener({ isLoaded: true, didJustFinish: true })); },
      replace(source) { assert(!this.released, 'Never replace a released player'); this.source = source; },
      seekTo: async () => { if (holdNextSeek) { holdNextSeek = false; await new Promise(resolve => { finishSeek = resolve; }); } }, setPlaybackRate() {} };
    players.push(player); return player;
  },
});
vm.runInContext(source, context);
async function run() {
  let finishDownload;
  const originalAsset = context.Asset;
  context.Asset = { fromModule: uri => ({ uri, downloadAsync: () => new Promise(resolve => { finishDownload = resolve; }) }) };
  const pendingRegistry = new Set();
  const pendingPlayer = context.createManagedAudioPlayer('delayed.mp3', {}, pendingRegistry);
  await new Promise(resolve => setImmediate(resolve));
  context.releaseRegisteredPlayers(pendingRegistry);
  finishDownload();
  await new Promise(resolve => setImmediate(resolve));
  assert(pendingPlayer.released);
  assert.equal(pendingPlayer.source, undefined, 'Download completion does not update a released native player');
  context.Asset = originalAsset;
  await context.startQuizMusic();
  assert(players.at(-1).playing);
  context.shutdownAudio({ preserveMusicRequest: true });
  assert(!players.at(-1).playing);
  assert(players.at(-1).released, 'Shutdown releases the native music decoder');
  await context.initializeAudio();
  assert(players.at(-1).playing, 'Provider remount restores requested quiz music');
  await context.setQuizMusicEnabled(false);
  context.shutdownAudio({ preserveMusicRequest: true });
  await context.initializeAudio();
  assert(!players.at(-1).playing, 'Remount respects music disabled');
  await context.setQuizMusicEnabled(true);
  assert(players.at(-1).playing);
  await context.setAudioAppActive(false);
  assert(!players.at(-1).playing);
  await context.setAudioAppActive(true);
  assert(players.at(-1).playing);
  nativeMode = null; // Simulate Expo Go replacing the shared session configuration.
  await context.setAudioAppActive(true);
  assert.equal(nativeMode.playsInSilentMode, true, 'Foreground restores playback in silent mode');
  nativeMode = null;
  await context.startQuizMusic();
  assert.equal(nativeMode.interruptionMode, process.env.TEST_AUDIO_PLATFORM === 'android' ? 'duckOthers' : 'mixWithOthers', 'Quiz entry restores shared session mode');
  await context.setAudioAppActive(false);
  rejectMode = true;
  await context.setAudioAppActive(true);
  assert(nativeActive, 'Mode failure must not leave shared audio disabled');
  rejectMode = false;
  blockActivation = true;
  const activation = context.setAudioAppActive(true);
  await new Promise(resolve => setImmediate(resolve));
  const beforeEffect = players.length;
  const effect = context.playSoundEffect('correct');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(players.length, beforeEffect, 'Effects wait for pending foreground activation');
  blockActivation = false;
  context.Asset = { fromModule: uri => ({ uri, downloadAsync: () => new Promise(resolve => { finishDownload = resolve; }) }) };
  releaseActivation();
  await activation;
  await new Promise(resolve => setImmediate(resolve));
  const coldEffect = players.at(-1);
  assert.equal(coldEffect.source, undefined);
  assert(!coldEffect.playing, 'First correct answer waits for its audio asset');
  finishDownload();
  await effect;
  assert(coldEffect.source, 'First correct cue has a source before playback');
  context.Asset = originalAsset;
  assert.equal(players.length, beforeEffect + 1);
  assert(players.at(-1).playing, 'Effect plays after activation');
  const previousEffect = players.at(-1);
  await context.playSoundEffect('wrong');
  assert(previousEffect.playing && !previousEffect.released, 'Correct cue continues when another cue plays');
  const wrongEffect = players.at(-1);
  await context.playSoundEffect('discovery');
  assert(wrongEffect.playing && !wrongEffect.released, 'Different effects overlap without releasing the older decoder');
  wrongEffect.finish();
  assert(wrongEffect.unregistered && wrongEffect.released && wrongEffect.listeners.size === 0, 'Finished effects release their decoder and status listener');
  holdNextSeek = true;
  const pageFlip = context.playSoundEffect('pageTurn');
  await new Promise(resolve => setImmediate(resolve));
  const pagePlayer = players.at(-1);
  await context.playSoundEffect('breedComplete');
  const unlockPlayer = players.at(-1);
  finishSeek(); await pageFlip;
  assert(pagePlayer.playing && unlockPlayer.playing, 'Breed unlock cannot cancel a page flip that is still preparing');
  await context.playSoundEffect('tierUnlock');
  assert(pagePlayer.playing && unlockPlayer.playing, 'Starting another reward does not cut off playing effects');
  pagePlayer.finish();
  assert(pagePlayer.released && unlockPlayer.playing, 'Finishing page flip only releases its own player');
  const beforePreload = players.length;
  await context.preloadCorrectSound();
  assert.equal(players.length, beforePreload, 'Correct preload reuses the existing player');
  const afterSwitch = players.length;
  await context.setSoundEffectsEnabled(false);
  assert(!unlockPlayer.playing && !previousEffect.playing, 'Muting stops overlapping effects');
  await context.playSoundEffect('discovery');
  assert.equal(players.length, afterSwitch, 'Disabled effects stay disabled');
  context.stopQuizMusic();
  context.shutdownAudio({ preserveMusicRequest: true });
  await context.initializeAudio();
  assert(!players.at(-1).playing, 'Leaving quiz keeps music stopped after remount');
  let touchStatus;
  const coldTouch = {
    isLoaded: false, plays: 0, seeks: 0,
    addListener(_event, listener) { touchStatus = listener; return { remove() { touchStatus = null; } }; },
    pause() {}, async seekTo() { assert(this.isLoaded); this.seeks++; },
    play() { assert(this.isLoaded); this.plays++; },
  };
  const unregisterTouch = context.registerTouchSoundPlayer(coldTouch);
  const firstTap = context.playTouchSound();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(coldTouch.plays, 0, 'First tap waits for native loading');
  assert.equal(coldTouch.seeks, 0, 'Never seek a source-less hook player');
  coldTouch.isLoaded = true;
  touchStatus({ isLoaded: true });
  await firstTap;
  assert.equal(coldTouch.plays, 1, 'First tap plays once the native player loads');
  assert.equal(touchStatus, null, 'Readiness listener is cleaned up');
  // Expo Android reports isLoaded=false after STATE_ENDED, while its full
  // status still identifies a loaded clip. No new event arrives until seek.
  coldTouch.isLoaded = false;
  coldTouch.currentStatus = { isLoaded: true, playbackState: 'ended' };
  coldTouch.seekTo = async function () { this.isLoaded = true; this.seeks++; };
  vm.runInContext('lastTouchSoundAt = 0', context);
  await context.playTouchSound();
  assert.equal(coldTouch.plays, 2, 'Completed Android touch sound rewinds without waiting for a load event');
  assert.equal(touchStatus, null, 'Replay does not install a loading listener');
  unregisterTouch();
  vm.runInContext('lastTouchSoundAt = 0', context);
  await context.playTouchSound();
  const fallbackTouch = players.at(-1);
  context.shutdownAudio();
  assert(fallbackTouch.released, 'Fallback touch player is owned and released too');
  await new Promise(resolve => setImmediate(resolve));
  assert(players.every(player => player.released), 'No managed native players survive teardown');
  console.log('Quiz audio: overlapping effects, delayed page-flip preparation, completion cleanup, mute, remount, activation and shutdown passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
