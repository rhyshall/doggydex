const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('lib/audio-manager.js', 'utf8');
let now = 0;
let pending;
const lobby = { mixGain: 0, isLoaded: false, playing: false, pause() {} };
const context = vm.createContext({
  Date: { now: () => now },
  setTimeout: callback => { pending = callback; return 1; },
  clearTimeout: () => { pending = null; },
  musicPlayer: null, lobbyPlayer: lobby, lobbyRequested: true, quizMusicRequested: false, gameOverMusicHeld: false,
  musicFade: null, fadeTimer: null, musicSuppressed: false, appIsActive: true,
  preferences: { lobbyMusicEnabled: true }, musicGain: 0.32,
  syncMusicPlayback() {},
});
vm.runInContext(source.slice(source.indexOf('const MUSIC_VOLUME'), source.indexOf('const QUIZ_MUSIC_TRIM'))
  + '\nconst QUIZ_MUSIC_TRIM = 1.05;\n'
  + source.slice(source.indexOf('function isMusicEnabled('), source.indexOf('function restoreMusicVolume('))
  + source.slice(source.indexOf('function cancelMusicFade('), source.indexOf('function syncMusicPlayback(')), context);
const tick = ms => { now += ms; const callback = pending; pending = null; assert(callback); callback(); };
vm.runInContext('fadeMusic(LOBBY_FADE_IN_MS)', context);
tick(3000);
assert.equal(lobby.volume, 0, 'Loading must not consume the fade');
lobby.isLoaded = true;
tick(3000);
assert.equal(lobby.volume, 0, 'Loaded but not playing must remain silent');
lobby.playing = true;
tick(25);
assert(lobby.volume > 0 && lobby.volume < 0.003, 'Playback begins softly');
const beforeStall = lobby.volume;
tick(2000);
assert(lobby.volume - beforeStall < 0.005, 'A stalled frame must not jump to full volume');
context.musicSuppressed = true;
const beforeSuppression = lobby.volume;
tick(1000);
assert.equal(lobby.volume, beforeSuppression, 'Suppression pauses fade progress');
context.musicSuppressed = false;
let previous = lobby.volume;
while (pending) {
  tick(25);
  assert(lobby.volume >= previous, 'Fade must rise smoothly');
  previous = lobby.volume;
}
assert(Math.abs(lobby.volume - 0.17 * 0.85) < 1e-10, 'Lobby target is 15% quieter');
console.log('PASS: lobby volume, delayed loading/playback, smooth fade, frame stalls, and suppression');
