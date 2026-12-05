const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/audio-manager.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
function harness() {
  let now = 1000, nextId = 0;
  const timers = new Map(), effects = [];
  const player = () => ({ mixGain: 0, volume: 0, isLoaded: true, playing: false, currentTime: 12,
    play() { this.playing = true; }, pause() { this.playing = false; },
    seekTo() { throw Error('Music must not restart'); }, remove() {},
  });
  const quiz = player(), lobby = player();
  quiz.mixGain = 1; quiz.playing = true;
  const ctx = vm.createContext({ console, require: value => value, Platform: { OS: 'web' }, __DEV__: false,
    Date: { now: () => now }, setTimeout: (fn, ms) => { const id = ++nextId; timers.set(id, { fn, at: now + ms }); return id; },
    clearTimeout: id => timers.delete(id), setAudioModeAsync: async () => {}, setIsAudioActiveAsync: async () => {},
    quiz, lobby, Asset: { fromModule: value => ({ uri: value, downloadAsync: async () => {} }) },
    createAudioPlayer: () => { const effect = { ...player(), duration: 1, replace() {}, seekTo: async () => {}, setPlaybackRate() {}, addListener: (_, callback) => { effect.onStatus = callback; return { remove() {} }; } }; effects.push(effect); return effect; },
  });
  vm.runInContext(source, ctx);
  vm.runInContext('initialized = true; musicPlayer = quiz; lobbyPlayer = lobby; quizMusicRequested = true; lobbyRequested = true; registeredMusicPlayers.add(quiz); registeredMusicPlayers.add(lobby); syncMusicPlayback();', ctx);
  return { ctx, quiz, lobby, effects, run: code => vm.runInContext(code, ctx), tick(ms) {
    const end = now + ms;
    while (true) {
      const entry = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!entry) break;
      timers.delete(entry[0]); now = entry[1].at; entry[1].fn();
    }
    now = end;
  } };
}
(async () => {
  const dex = harness();
  dex.ctx.finishQuizMusic(); dex.tick(700);
  await dex.ctx.stopQuizMusic();
  const dexSource = fs.readFileSync('app/doggydex.jsx', 'utf8');
  const musicEffect = dexSource.match(/useEffect\(\(\) => \{\s*(if[^\n]+startLobbyMusic\(\);)\s*\}, \[([^\]]+)\]\);/);
  assert(musicEffect, 'Doggydex has a lobby music focus effect');
  assert(musicEffect[2].includes('isSignedIn'), 'Music reacts when authentication completes');
  const enterDex = new Function('isFocused', 'checkedAuth', 'awaitingSignIn', 'isSignedIn', 'needsUsernameSetup', 'auth', 'startLobbyMusic', musicEffect[1]);
  let lobbyRequest;
  const requestLobby = () => { lobbyRequest = dex.ctx.startLobbyMusic(); };
  const auth = { currentUser: { uid: 'trainer' } };
  enterDex(false, true, false, true, false, auth, requestLobby);
  enterDex(true, false, false, true, false, auth, requestLobby);
  enterDex(true, true, true, true, false, auth, requestLobby);
  enterDex(true, true, false, false, false, { currentUser: null }, requestLobby);
  assert.equal(lobbyRequest, undefined, 'Unfocused, pending auth and signed-out screens do not start music');
  enterDex(true, true, false, true, false, auth, requestLobby);
  assert(lobbyRequest, 'Entering Doggydex after Game Over requests lobby music for an established trainer');
  await lobbyRequest; dex.tick(900);
  assert.equal(dex.lobby.playing, true);
  assert.equal(dex.lobby.mixGain, 1);
  assert.equal(dex.quiz.playing, false);
  const h = harness();
  h.ctx.finishQuizMusic(); h.tick(350);
  assert(Math.abs(h.quiz.mixGain - 0.5) < 0.001);
  assert.equal(h.lobby.volume, 0);
  h.ctx.finishQuizMusic(); // Duplicate presentation must not restart the fade.
  await h.ctx.stopQuizMusic(); // Blur/unmount must not bring back lobby music.
  h.tick(350);
  assert.equal(h.quiz.volume, 0); assert.equal(h.quiz.playing, false);
  await h.ctx.playSoundEffect('gameOver');
  assert.equal(h.effects.length, 1); assert.equal(h.effects[0].playing, true);
  await h.ctx.setAudioAppActive(false); await h.ctx.setAudioAppActive(true);
  h.tick(2000);
  assert.equal(h.quiz.volume, 0); assert.equal(h.lobby.playing, false);
  await h.ctx.startLobbyMusic(); h.tick(450);
  assert(h.lobby.mixGain > 0.4 && h.lobby.mixGain < 0.6);
  h.tick(450); assert.equal(h.lobby.mixGain, 1); assert.equal(h.quiz.playing, false);
  const muted = harness();
  muted.run('preferences.quizMusicEnabled = false; preferences.lobbyMusicEnabled = false; syncMusicPlayback();');
  muted.ctx.finishQuizMusic(); muted.tick(700);
  await muted.ctx.playSoundEffect('gameOver'); assert.equal(muted.effects[0].playing, true);
  await muted.ctx.startLobbyMusic(); muted.tick(1000); assert.equal(muted.lobby.volume, 0);
  const silentEffects = harness();
  silentEffects.run('preferences.soundEffectsEnabled = false;');
  silentEffects.ctx.finishQuizMusic();
  await silentEffects.ctx.playSoundEffect('gameOver'); assert.equal(silentEffects.effects.length, 0);
  silentEffects.tick(700); await silentEffects.ctx.startQuizMusic(); silentEffects.tick(700);
  assert.equal(silentEffects.quiz.mixGain, 1); assert.equal(silentEffects.lobby.volume, 0);
  const rapid = harness();
  rapid.run('musicGain = 0.1;');
  rapid.ctx.finishQuizMusic(); rapid.tick(100);
  const home = rapid.ctx.startLobbyMusic();
  const replay = rapid.ctx.startQuizMusic();
  await Promise.all([home, replay]); rapid.tick(2000);
  assert.equal(rapid.quiz.mixGain, 1); assert.equal(rapid.lobby.volume, 0);
  assert(Math.abs(rapid.quiz.volume - rapid.run('MUSIC_VOLUME * MUSIC_BALANCE * QUIZ_MUSIC_TRIM')) < 1e-10, 'Rapid replay restores normal volume even after an interrupted duck');
  rapid.ctx.finishQuizMusic();
  const staleReplay = rapid.ctx.startQuizMusic();
  rapid.ctx.finishQuizMusic();
  await staleReplay; rapid.tick(2000);
  assert.equal(rapid.quiz.volume, 0); assert.equal(rapid.lobby.volume, 0);
  const rewards = harness();
  const normalVolume = rewards.quiz.volume;
  await rewards.ctx.playSoundEffect('discovery');
  assert(Math.abs(rewards.quiz.volume - normalVolume * 0.8) < 1e-10, 'Discovery lowers music by exactly 20%');
  rewards.effects[0].onStatus({ didJustFinish: true });
  assert.equal(rewards.quiz.volume, normalVolume, 'Discovery restores music immediately on completion');
  await rewards.ctx.playSoundEffect('breedComplete');
  assert(Math.abs(rewards.quiz.volume - normalVolume * 0.2) < 1e-10, 'Completion lowers music to 20%');
  rewards.effects[1].onStatus({ currentTime: 2.4 });
  assert(Math.abs(rewards.quiz.volume - normalVolume * 0.2) < 1e-10, 'Keep reduction during the opening phrase');
  rewards.effects[1].onStatus({ currentTime: 2.5 });
  assert(Math.abs(rewards.quiz.volume - normalVolume * 0.2) < 1e-10, 'Fade starts at the ducked volume');
  rewards.tick(200);
  assert(rewards.quiz.volume > normalVolume * 0.5 && rewards.quiz.volume < normalVolume * 0.7, 'Music rises smoothly midway through the 400ms fade');
  rewards.effects[1].onStatus({ currentTime: 2.7 });
  rewards.tick(200);
  assert.equal(rewards.quiz.volume, normalVolume, 'Restore after 400ms; repeated status events do not restart the fade');
  assert.equal(rewards.effects[1].playing, true, 'Completion sound continues after music returns');
  rewards.tick(5000);
  rewards.effects[1].onStatus({ didJustFinish: true });
  assert.equal(rewards.quiz.volume, normalVolume, 'Restore immediately on completion without a timer or fade');
  assert.equal(rewards.quiz.playing, true);
  assert.equal(rewards.quiz.currentTime, 12, 'Music does not restart');
  await rewards.ctx.playSoundEffect('breedComplete');
  rewards.run('setRegisteredMusicVolume(0.1)');
  rewards.effects[2].onStatus({ didJustFinish: true });
  assert.equal(rewards.quiz.volume, 0.1 * 0.85 * 1.05, 'Respect other active music ducking after completion');
  const overlap = harness();
  await overlap.ctx.playSoundEffect('discovery');
  await overlap.ctx.playSoundEffect('breedComplete');
  assert.equal(overlap.effects[0].playing, true, 'Completion does not cancel another effect player');
  const completion = overlap.effects[1];
  let rewinds = 0;
  completion.seekTo = async () => { rewinds++; };
  overlap.tick(200);
  await overlap.ctx.playSoundEffect('breedComplete');
  assert.equal(rewinds, 0, 'Repeated completion does not rewind an active fanfare');
  assert.equal(overlap.effects.length, 2);
  await overlap.ctx.playSoundEffect('levelUp');
  assert.equal(completion.playing, true, 'Next reward must not silence completion');
  assert.equal(overlap.effects[2].playing, true);
  const concurrent = harness();
  await Promise.all([concurrent.ctx.playSoundEffect('breedComplete'), concurrent.ctx.playSoundEffect('breedComplete')]);
  assert.equal(concurrent.effects.length, 1, 'Concurrent completion requests allocate one player');
  const ad = harness();
  ad.ctx.setAdMusicSuppressed(true);
  assert.equal(ad.quiz.playing, false);
  ad.ctx.setMusicSuppressed(false); // A route update cannot override the ad pause.
  await ad.ctx.setAudioAppActive(false); await ad.ctx.setAudioAppActive(true);
  assert.equal(ad.quiz.playing, false);
  ad.ctx.setAdMusicSuppressed(false);
  assert.equal(ad.quiz.playing, true);
  assert.equal(ad.quiz.currentTime, 12, 'Ad dismissal preserves playback position');
  ad.ctx.setMusicSuppressed(true);
  ad.ctx.setAdMusicSuppressed(true); ad.ctx.setAdMusicSuppressed(false);
  assert.equal(ad.quiz.playing, false, 'Ad dismissal respects login suppression');
  console.log('PASS: 700ms Game Over fade, silent review/foreground, 900ms home fade, replay, independent settings and stale navigation requests');
})().catch(error => { console.error(error); process.exitCode = 1; });
