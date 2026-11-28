const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
async function check(stage) {
  let resume;
  const blocked = new Promise(resolve => { resume = resolve; });
  let first = true;
  const players = [];
  const ctx = vm.createContext({
    console, require: value => value, Platform: { OS: 'android' }, setTimeout, clearTimeout,
    AsyncStorage: { getItem: () => stage === 'storage' && first ? (first = false, blocked) : Promise.resolve(null) },
    setAudioModeAsync: () => stage === 'activation' && first ? (first = false, blocked) : Promise.resolve(),
    setIsAudioActiveAsync: async () => {},
    Asset: { fromModule: uri => ({ uri, downloadAsync: async () => {} }) },
    createAudioPlayer: () => {
      const player = { playing: false, isLoaded: true, replace() {},
        play() { this.playing = true; }, pause() { this.playing = false; },
        remove() {}, release() { this.released = true; }, addListener() { return { remove() {} }; } };
      players.push(player); return player;
    },
  });
  const load = () => vm.runInContext(`(() => { ${source}\nreturn { initializeAudio, shutdownAudio }; })()`, ctx);
  const old = load();
  const pending = old.initializeAudio();
  await new Promise(resolve => setImmediate(resolve));
  const current = load();
  await current.initializeAudio();
  assert.equal(players.length, 1);
  resume(null);
  await pending;
  assert.equal(players.length, 1, `Retired ${stage} continuation must not create a second player`);
  assert.equal(players[0].released, undefined, 'Stale initialization must not release the current player');
  await old.initializeAudio();
  assert.equal(players.length, 1);
  current.shutdownAudio();
}
(async () => {
  await check('storage');
  await check('activation');
  console.log('PASS: delayed storage and native activation cannot revive music after Fast Refresh');
})().catch(error => { console.error(error); process.exitCode = 1; });
