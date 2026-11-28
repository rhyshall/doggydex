const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
let now = 1000, failNext = false;
const players = [];
const ctx = vm.createContext({ console, require: x => x, Platform: { OS: 'android' },
  Date: { now: () => now },
  setTimeout: (fn, ms) => setTimeout(fn, ms === 2000 ? 5 : ms), clearTimeout,
  Asset: { fromModule: uri => ({ uri, downloadAsync: async () => {} }) },
  createAudioPlayer: () => {
    const fail = failNext;
    failNext = false;
    const listeners = new Set();
    const p = { volume: 0, currentTime: 0, isLoaded: !fail, audiblePlays: 0, silentPlays: 0, seeks: 0,
      get muted() { return this.volume === 0; }, set muted(value) { this.volume = value ? 0 : 1; },
      addListener(_, fn) { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
      emit(status) { [...listeners].forEach(fn => fn(status)); },
      replace() {}, setPlaybackRate() {}, pause() {}, async seekTo() { this.seeks++; },
      remove() {}, release() { this.released = true; },
      play() {
        assert(!this.released);
        if (this.muted) {
          this.silentPlays++;
          setImmediate(() => this.emit({ currentTime: 0.05, didJustFinish: true }));
        } else this.audiblePlays++;
      },
    };
    players.push(p); return p;
  },
});
vm.runInContext(source, ctx);
vm.runInContext('initialized = true;', ctx);
(async () => {
  await ctx.playSoundEffect('breedComplete');
  const complete = players[0];
  assert.equal(complete.silentPlays, 0, 'Completion never plays muted');
  assert.equal(complete.seeks, 1, 'Restore the original rewind before playing completion');
  assert.equal(complete.audiblePlays, 1, 'First playback is the audible fanfare');
  assert.equal(complete.muted, false);
  assert.equal(complete.volume, 0.2 * 1.15, 'Music reduction does not mute the completion effect');
  assert.equal(complete.released, undefined);
  assert.equal(vm.runInContext('rewardMusicPlayers.get(sfxPlayers[SFX.BREED_COMPLETE])', ctx), 0.2);
  await ctx.playSoundEffect('breedComplete');
  assert.equal(complete.audiblePlays, 1, 'Duplicate completion does not restart');
  for (const cue of ['streak', 'countdownTick', 'timerWarning']) {
    now += 200;
    await ctx.playSoundEffect(cue);
    assert.equal(complete.released, undefined, `${cue} must not cut off completion`);
  }
  complete.emit({ currentTime: 2.5 });
  now += 400;
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(vm.runInContext('rewardMusicPlayers.size', ctx), 0, 'Music recovers after the opening');
  assert.equal(complete.released, undefined, 'Fanfare continues after music recovers');
  now += 200;
  await ctx.playSoundEffect('pageTurn');
  assert.equal(complete.released, undefined, 'Page turn must not dispose completion before it is heard');
  complete.emit({ didJustFinish: true });
  assert.equal(complete.released, true, 'Completion releases itself when finished');
  now += 200;
  failNext = true;
  await ctx.playSoundEffect('breedComplete');
  assert.equal(vm.runInContext('sfxPlayers[SFX.BREED_COMPLETE]', ctx), undefined, 'Failed load releases duplicate guard');
  now += 200;
  await ctx.playSoundEffect('breedComplete');
  const retry = players.at(-1);
  assert.equal(retry.audiblePlays, 1, 'Later completion can retry successfully');
  retry.emit({ didJustFinish: true });
  assert.equal(retry.released, true, 'Audible completion still releases its player');
  console.log('PASS: independent completion playback, no muted warmup, overlapping cues, 20% music dip, natural completion and failed-load retry.');
})().catch(error => { console.error(error); process.exitCode = 1; });
