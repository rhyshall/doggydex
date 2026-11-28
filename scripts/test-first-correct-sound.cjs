const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
let now = 1000, inTap = false;
const players = [];
const context = vm.createContext({ console, require: value => value, Platform: { OS: 'web' }, __DEV__: false,
  Date: { now: () => now }, setTimeout, clearTimeout,
  Asset: { fromModule: uri => ({ uri, downloadAsync: async () => {} }) },
  createAudioPlayer: () => {
    const listeners = new Set();
    const player = { attached: false, isLoaded: false, plays: 0, rewinds: 0, silentPlays: 0,
      addListener(event, callback) { listeners.add(callback); return { remove: () => listeners.delete(callback) }; },
      replace() {
        this.attached = true;
        setImmediate(() => {
          this.isLoaded = true;
          listeners.forEach(callback => callback({ isLoaded: true, currentTime: 0 }));
        });
      }, pause() {},
      seekTo: async function () { this.rewinds++; },
      setPlaybackRate(rate) { assert.equal(rate, 1); },
      play() {
        assert(this.attached);
        if (this.muted) {
          assert(this.isLoaded, 'Warmup waits for native readiness');
          this.silentPlays++;
          setImmediate(() => listeners.forEach(callback => callback({ currentTime: 0.05 })));
          return;
        }
        assert(inTap, 'Correct cue must play during the answer');
        if (context.Platform.OS === 'android') assert.equal(this.silentPlays, 0, 'Android first playback must be audible');
        this.plays++;
      },
    };
    players.push(player); return player;
  },
});
vm.runInContext(source, context);
vm.runInContext('initialized = true;', context);
(async () => {
  await context.preloadCorrectSound();
  assert.equal(players.length, 1); assert(players[0].attached);
  await context.preloadCorrectSound(); assert.equal(players.length, 1, 'Repeated preload reuses the cue');
  inTap = true;
  const first = context.playSoundEffect('correct');
  assert.equal(players[0].plays, 1, 'First answer starts audio before returning');
  inTap = false; await first;
  now += 200;
  inTap = true; await context.playSoundEffect('correct'); inTap = false;
  assert.equal(players[0].plays, 2); assert.equal(players[0].rewinds, 1);
  vm.runInContext('preferences.soundEffectsEnabled = false;', context);
  now += 200; await context.playSoundEffect('correct'); assert.equal(players[0].plays, 2);
  vm.runInContext('preferences.soundEffectsEnabled = true; appIsActive = false;', context);
  await context.playSoundEffect('correct'); assert.equal(players[0].plays, 2);
  assert.equal(players[0].volume, 0.08, 'Correct sound volume is 8%');
  vm.runInContext("Platform.OS = 'android'; appIsActive = true; sfxPlayers = {};", context);
  now += 200;
  inTap = true;
  const preparing = context.preloadCorrectSound();
  await context.playSoundEffect('correct');
  await preparing;
  assert.equal(players[1].plays, 1, 'Cold native first answer plays');
  assert.equal(players[1].silentPlays, 0, 'Concurrent preload and answer share source loading without muted playback');
  assert.equal(players[1].rewinds, 0, 'First audible play starts from the loaded initial position');
  assert.equal(Boolean(players[1].muted), false);
  now += 200;
  await context.playSoundEffect('correct');
  inTap = false;
  assert.equal(players[1].plays, 2);
  assert.equal(players[1].rewinds, 1, 'Later native answers rewind');
  console.log('PASS: web tap playback, delayed Android readiness, shared source loading, first and repeated answers, mute/background guards and unchanged volume');
})().catch(error => { console.error(error); process.exitCode = 1; });
