import { Asset } from 'expo-asset';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const AUDIO_PREFERENCES_KEY = 'doggydex.audio.preferences.v1';
const MASTER_VOLUME = 1.1;
const MUSIC_BALANCE = 0.85;
const MUSIC_VOLUME = 0.352 * MASTER_VOLUME;
// Reduce normal lobby playback by 15%, preserving fade and duck envelopes.
const LOBBY_MUSIC_TRIM = (0.17 * 0.85 * 1.1 * MASTER_VOLUME) / MUSIC_VOLUME;
const LOBBY_FADE_IN_MS = 1800;
const QUIZ_MUSIC_TRIM = 1.05;
const DUCKED_MUSIC_VOLUME = 0.154 * MASTER_VOLUME;
const QUIZ_DUCKED_MUSIC_VOLUME = 0.11 * MASTER_VOLUME;
const SFX_VOLUME = 0.22 * MASTER_VOLUME;
const STARTER_BONUS_VOLUME = SFX_VOLUME * 0.72;
const LEADERBOARDS_UNLOCK_VOLUME = SFX_VOLUME * 1.15;
const ALL_BREEDS_UNLOCKED_VOLUME = SFX_VOLUME * 1.2;
const LEGENDARY_UNLOCK_VOLUME = 0.33 * MASTER_VOLUME;
const LEVEL_UP_VOLUME = SFX_VOLUME * 0.85;
const GAME_OVER_VOLUME = SFX_VOLUME * 0.8 * 1.15;
const COAT_UNLOCK_VOLUME = SFX_VOLUME * 0.5508;
const HIGH_SCORE_VOLUME = 0.308 * MASTER_VOLUME;
const BREED_COMPLETE_VOLUME = SFX_VOLUME * 1.15 * 1.14;
const BREED_COMPLETE_MUSIC_DIP_SECONDS = 2.5;
const TIER_UNLOCK_VOLUME = SFX_VOLUME * 1.33 * 1.2;
const RANK_UP_VOLUME = SFX_VOLUME * 1.3;
const CORRECT_SFX_VOLUME = 0.05695 * MASTER_VOLUME * 0.85;
const WRONG_SFX_VOLUME = 0.30 * MASTER_VOLUME * 1.15;
const TIMES_UP_VOLUME = 0.495 * MASTER_VOLUME;
const SFX_PLAYBACK_RATE = 0.82;
const CORRECT_SFX_PLAYBACK_RATE = 1;
const SFX_MIN_INTERVAL_MS = 100;
const TOUCH_SOUND_VOLUME = 0.06732 * MASTER_VOLUME;
const PAGE_TURN_VOLUME = 0.2464 * MASTER_VOLUME;
const GAME_AUDIO_MODE = {
  playsInSilentMode: true,
  allowsRecording: false,
  shouldPlayInBackground: false,
  shouldRouteThroughEarpiece: false,
  // Android mixWithOthers skips requesting audio focus entirely. Request
  // transient focus so game audio can recover after TTS/other interruptions.
  interruptionMode: Platform.OS === 'android' ? 'duckOthers' : 'mixWithOthers',
};
const GLOBAL_MUSIC_PLAYERS_KEY = '__doggyDexMusicPlayers';
const GLOBAL_SFX_PLAYERS_KEY = '__doggyDexSfxPlayers';
const GLOBAL_TOUCH_PLAYERS_KEY = '__doggyDexFallbackTouchPlayers';
const GLOBAL_FEEDBACK_PREFERENCES_KEY = '__doggyDexFeedbackPreferences';
const GLOBAL_FEEDBACK_LISTENERS_KEY = '__doggyDexFeedbackListeners';
const DEFAULT_PREFERENCES = {
  lobbyMusicEnabled: true,
  quizMusicEnabled: true,
  soundEffectsEnabled: true,
  touchSoundsEnabled: true,
  hapticsEnabled: true,
};

// Fast Refresh can re-evaluate this module without releasing the previous native
// player. Keep the registry outside the module so every surviving player remains
// controllable by the Settings toggle.
const registeredMusicPlayers = globalThis[GLOBAL_MUSIC_PLAYERS_KEY]
  || (globalThis[GLOBAL_MUSIC_PLAYERS_KEY] = new Set());
const registeredSfxPlayers = globalThis[GLOBAL_SFX_PLAYERS_KEY]
  || (globalThis[GLOBAL_SFX_PLAYERS_KEY] = new Set());
const registeredTouchPlayers = globalThis[GLOBAL_TOUCH_PLAYERS_KEY]
  || (globalThis[GLOBAL_TOUCH_PLAYERS_KEY] = new Set());
const preferences = globalThis[GLOBAL_FEEDBACK_PREFERENCES_KEY]
  || (globalThis[GLOBAL_FEEDBACK_PREFERENCES_KEY] = { ...DEFAULT_PREFERENCES });
function migrateAudioPreferences(saved = {}) {
  const migrated = { ...DEFAULT_PREFERENCES };
  Object.keys(migrated).forEach(key => {
    if (typeof saved[key] === 'boolean') migrated[key] = saved[key];
  });
  // Preserve a legacy mute for both categories; explicit split choices win.
  for (const key of ['lobbyMusicEnabled', 'quizMusicEnabled']) {
    if (typeof saved[key] !== 'boolean' && typeof saved.gameMusicEnabled === 'boolean') {
      migrated[key] = saved.gameMusicEnabled;
    }
  }
  return migrated;
}
Object.assign(preferences, migrateAudioPreferences(preferences));
delete preferences.gameMusicEnabled;
const listeners = globalThis[GLOBAL_FEEDBACK_LISTENERS_KEY]
  || (globalThis[GLOBAL_FEEDBACK_LISTENERS_KEY] = new Set());

export const SFX = Object.freeze({
  CORRECT: 'correct',
  STREAK: 'streak',
  STARTER_BONUS: 'starterBonus',
  WRONG: 'wrong',
  TIMES_UP: 'timesUp',
  TIMER_WARNING: 'timerWarning',
  COUNTDOWN_TICK: 'countdownTick',
  PAGE_TURN: 'pageTurn',
  DISCOVERY: 'discovery',
  COAT_UNLOCK: 'coatUnlock',
  NOT_HERE_UNLOCK: 'notHereUnlock',
  BREED_COMPLETE: 'breedComplete',
  DOGGYDEX_COMPLETE: 'doggydexComplete',
  ALL_BREEDS_UNLOCKED: 'allBreedsUnlocked',
  MASTERY_STAMP: 'masteryStamp',
  ULTIMATE_DOG_MASTER: 'ultimateDogMaster',
  LEVEL_UP: 'levelUp',
  GRADUATION: 'graduation',
  LEGENDARY_UNLOCK: 'legendaryUnlock',
  LEADERBOARDS_UNLOCK: 'leaderboardsUnlock',
  TIER_UNLOCK: 'tierUnlock',
  RANK_UNLOCK: 'rankUnlock',
  RANK_UP: 'rankUp',
  GAME_OVER: 'gameOver',
  HIGH_SCORE: 'highScore',
});

export const HAPTIC = Object.freeze({
  LIGHT: 'light',
  MEDIUM: 'medium',
  HEAVY: 'heavy',
  SUCCESS: 'success',
  RANK_UNLOCK: 'rankUnlock',
});

const MUSIC_SOURCES = {
  lobbyOne: require('../assets/audio/music/lobby_melody_one.mp3'),
  lobbyTwo: require('../assets/audio/music/lobby_melody_two.mp3'),
  quiz: require('../assets/audio/music/quiz_adventure.mp3'),
};

const MUSIC_DUCK_DURATIONS = {
  [SFX.DOGGYDEX_COMPLETE]: 4500,
  [SFX.ALL_BREEDS_UNLOCKED]: 4500,
  [SFX.MASTERY_STAMP]: 1000,
  [SFX.ULTIMATE_DOG_MASTER]: 6600,
  [SFX.LEVEL_UP]: 920,
  [SFX.GRADUATION]: 920,
  [SFX.LEGENDARY_UNLOCK]: 4500,
  [SFX.LEADERBOARDS_UNLOCK]: 920,
  [SFX.TIER_UNLOCK]: 1650,
  [SFX.RANK_UP]: 2000,
  [SFX.HIGH_SCORE]: 1800,
};

const SFX_SOURCES = {
  [SFX.STREAK]: require('../assets/audio/sfx/streak.mp3'),
  [SFX.STARTER_BONUS]: require('../assets/audio/sfx/starter_bonus.mp3'),
  [SFX.CORRECT]: require('../assets/audio/sfx/correct.mp3'),
  [SFX.WRONG]: require('../assets/audio/sfx/wrong.mp3'),
  [SFX.TIMES_UP]: require('../assets/audio/sfx/wrong.mp3'),
  [SFX.TIMER_WARNING]: require('../assets/audio/sfx/timer_warning.mp3'),
  [SFX.COUNTDOWN_TICK]: require('../assets/audio/sfx/countdown_tick.mp3'),
  [SFX.PAGE_TURN]: require('../assets/audio/sfx/page_turn.mp3'),
  [SFX.DISCOVERY]: require('../assets/audio/sfx/discovery.mp3'),
  [SFX.COAT_UNLOCK]: require('../assets/audio/sfx/coat_unlocked.mp3'),
  [SFX.NOT_HERE_UNLOCK]: require('../assets/audio/sfx/not_here_unlock.mp3'),
  [SFX.BREED_COMPLETE]: require('../assets/audio/sfx/breed_complete.mp3'),
  [SFX.DOGGYDEX_COMPLETE]: require('../assets/audio/sfx/doggydex_complete.mp3'),
  [SFX.ALL_BREEDS_UNLOCKED]: require('../assets/audio/sfx/doggydex_complete.mp3'),
  [SFX.MASTERY_STAMP]: require('../assets/audio/sfx/mastery_stamp.mp3'),
  [SFX.ULTIMATE_DOG_MASTER]: require('../assets/audio/sfx/ultimate_dog_master.mp3'),
  [SFX.LEVEL_UP]: require('../assets/audio/sfx/level_up.mp3'),
  [SFX.GRADUATION]: require('../assets/audio/sfx/graduate.mp3'),
  [SFX.LEGENDARY_UNLOCK]: require('../assets/audio/sfx/legendary_unlock.mp3'),
  [SFX.LEADERBOARDS_UNLOCK]: require('../assets/audio/sfx/leaderboards_unlock.mp3'),
  [SFX.RANK_UP]: require('../assets/audio/sfx/rank_up.mp3'),
  [SFX.TIER_UNLOCK]: require('../assets/audio/sfx/tier_unlock.mp3'),
  // Rank celebrations keep their visuals/haptics but no longer play the slow
  // ascending cue. Leave this event unmapped so existing callers stay silent.
  [SFX.GAME_OVER]: require('../assets/audio/sfx/game_over.mp3'),
  [SFX.HIGH_SCORE]: require('../assets/audio/sfx/high_score_voice.mp3'),
};

const TOUCH_SOUND_SOURCE = require('../assets/audio/sfx/touch.mp3');

let initialized = false;
let retired = false;
let initializationPromise = null;
let musicPlayer = null;
let musicStatusSubscription = null;
let currentMusicTrack = 'quiz';
let quizMusicRequested = false;
let gameOverMusicHeld = false;
let lobbyPlayer = null;
let lobbySubscription = null;
let lobbyTrack = 'lobbyOne';
let lobbyRequested = false;
let lobbyPosition = 0;
let musicFade = null;
let fadeTimer = null;
let musicGain = MUSIC_VOLUME;
let musicSuppressed = false;
let adMusicSuppressed = false;

export function setAdMusicSuppressed(value) {
  adMusicSuppressed = Boolean(value);
  syncMusicPlayback();
}
let musicRequestId = 0;
let lobbySeeking = false;
let lobbyRestorePosition = 0;

export function setMusicSuppressed(value) {
  musicSuppressed = Boolean(value);
  syncMusicPlayback();
}
let musicDuckTimeout = null;
let musicDuckFadeTimer = null;
let musicDuckEndsAt = 0;
const rewardMusicPlayers = new Map();
const rewardMusicFadeTimers = new Map();
let sfxPlayers = {};
const sfxSubscriptions = new Map();
const sfxRequests = new Map();
let touchSoundPlayer = null;
let appIsActive = true;
let audioActivationPromise = Promise.resolve();
const lastPlayedAt = new Map();
let lastTouchSoundAt = 0;

function notify() {
  const snapshot = { ...preferences };
  listeners.forEach((listener) => listener(snapshot));
}

function setRegisteredMusicVolume(volume) {
  musicGain = volume;
  registeredMusicPlayers.forEach((player) => {
    try {
      applyMusicVolume(player);
    } catch {
      registeredMusicPlayers.delete(player);
    }
  });
}

function isMusicEnabled(player) {
  return player === lobbyPlayer ? preferences.lobbyMusicEnabled : preferences.quizMusicEnabled;
}

function applyMusicVolume(player) {
  const gain = Math.min(musicGain, ...Array.from(rewardMusicPlayers.values(), multiplier => MUSIC_VOLUME * multiplier));
  player.volume = (player.mixGain || 0) * gain
    * MUSIC_BALANCE * (player === lobbyPlayer ? LOBBY_MUSIC_TRIM : QUIZ_MUSIC_TRIM) * (isMusicEnabled(player) ? 1 : 0);
}

function setRewardMusicPlayer(player, multiplier) {
  clearTimeout(rewardMusicFadeTimers.get(player));
  rewardMusicFadeTimers.delete(player);
  if (multiplier == null) rewardMusicPlayers.delete(player);
  else rewardMusicPlayers.set(player, multiplier);
  setRegisteredMusicVolume(musicGain);
}

function fadeOutRewardMusicDip(player) {
  if (rewardMusicFadeTimers.has(player) || !rewardMusicPlayers.has(player)) return;
  const from = rewardMusicPlayers.get(player);
  const started = Date.now();
  const tick = () => {
    if (!rewardMusicPlayers.has(player)) return;
    const progress = Math.min(1, (Date.now() - started) / 400);
    if (progress >= 1) { setRewardMusicPlayer(player, null); return; }
    rewardMusicPlayers.set(player, from + (1 - from) * progress);
    setRegisteredMusicVolume(musicGain);
    rewardMusicFadeTimers.set(player, setTimeout(tick, 16));
  };
  tick();
}

function restoreMusicVolume() {
  if (musicDuckTimeout) clearTimeout(musicDuckTimeout);
  clearTimeout(musicDuckFadeTimer);
  musicDuckFadeTimer = null;
  musicDuckEndsAt = 0;
  musicDuckTimeout = null;
  setRegisteredMusicVolume(MUSIC_VOLUME);
}

function fadeMusicGain(target, duration) {
  clearTimeout(musicDuckFadeTimer);
  const from = musicGain;
  const started = Date.now();
  const tick = () => {
    const progress = Math.min(1, (Date.now() - started) / duration);
    setRegisteredMusicVolume(from + (target - from) * progress);
    musicDuckFadeTimer = progress < 1 ? setTimeout(tick, 16) : null;
  };
  tick();
}

function getMusicDuckDuration(name, durationSeconds) {
  const minimum = MUSIC_DUCK_DURATIONS[name];
  const duration = (durationSeconds || 0) * 1000;
  return Math.max(minimum, duration);
}

function duckMusic(duration) {
  if (!quizMusicRequested && !lobbyRequested) return;
  if (musicDuckTimeout) clearTimeout(musicDuckTimeout);
  // Compensate for quiz trim while retaining the master-adjusted duck level.
  if (quizMusicRequested) fadeMusicGain(QUIZ_DUCKED_MUSIC_VOLUME / QUIZ_MUSIC_TRIM, 150);
  else setRegisteredMusicVolume(DUCKED_MUSIC_VOLUME);
  // A shorter overlapping cue must not restore music over a longer reward.
  musicDuckEndsAt = Math.max(musicDuckEndsAt, Date.now() + duration + 120);
  musicDuckTimeout = setTimeout(() => {
    musicDuckTimeout = null;
    musicDuckEndsAt = 0;
    if (quizMusicRequested) fadeMusicGain(MUSIC_VOLUME, 300);
    else restoreMusicVolume();
  }, musicDuckEndsAt - Date.now());
}

function releaseRegisteredPlayers(players) {
  players.forEach((player) => {
    if (rewardMusicPlayers.has(player)) setRewardMusicPlayer(player, null);
    // Invalidate ownership before native teardown can deliver another status.
    // remove/release may finish asynchronously; silence and pause explicitly.
    registeredMusicPlayers.delete(player);
    registeredSfxPlayers.delete(player);
    registeredTouchPlayers.delete(player);
    sfxSubscriptions.get(player)?.remove();
    sfxSubscriptions.delete(player);
    try { player.volume = 0; } catch { /* Already released. */ }
    try { player.pause(); } catch { /* Already released. */ }
    try {
      player.remove();
    } catch { /* The native player may already have been released. */ }
    // expo-audio 1.1.1 Android remove() only removes the registry entry.
    // SharedObject.release() invokes AudioPlayer.sharedObjectDidRelease(),
    // which actually releases ExoPlayer and its decoder/update coroutine.
    try {
      player.release();
    } catch { /* Safe if an earlier teardown already released the shared object. */ }
  });
  players.clear();
}

// expo-audio's imperative downloadFirst continuation can call replace() after
// release(). Own that continuation so recycled effects never touch dead players.
function createManagedAudioPlayer(source, options, registry) {
  const player = createAudioPlayer(null, { ...options, downloadFirst: false });
  registry.add(player);
  const preparation = Promise.resolve().then(async () => {
    const asset = Asset.fromModule(source);
    try {
      await asset.downloadAsync();
    } catch (error) {
      // A development-server/cache download failure must not leave a player
      // permanently source-less. Expo's own downloadFirst path also falls back
      // to the original asset URI when preparing a local copy fails.
      if (registry.has(player)) console.warn('[AUDIO] Local audio download failed; using original asset', error);
    }
    if (!registry.has(player)) return;
    player.replace({ uri: asset.localUri || asset.uri });
  }).catch(error => {
    if (registry.has(player)) console.warn('[AUDIO] Failed to prepare local audio asset', error);
  });
  audioPreparations.set(player, preparation);
  return player;
}

const audioPreparations = new WeakMap();

async function waitForNativeAudio(player) {
  await audioPreparations.get(player);
  // Android's isLoaded getter only recognizes STATE_READY. A completed clip
  // is STATE_ENDED, but currentStatus correctly reports it as loaded so it
  // can be rewound. Waiting for another event there blocks every later tap.
  const isReady = () => player.isLoaded !== false || player.currentStatus?.isLoaded === true;
  if (isReady()) return true;
  return new Promise(resolve => {
    let subscription;
    const finish = ready => {
      clearTimeout(timeout);
      subscription?.remove();
      resolve(ready);
    };
    // Do not replay an old tap long after a failed load.
    const timeout = setTimeout(() => finish(false), 2000);
    subscription = player.addListener('playbackStatusUpdate', status => {
      // Android also emits isLoaded=true when loading stops in STATE_IDLE.
      // Require the decoder's ready/ended state, not that transient flag.
      if (isReady() || (status.isLoaded && (Platform.OS !== 'android'
        || status.playbackState === 'ready' || status.playbackState === 'ended'))) finish(true);
    });
    if (isReady()) finish(true);
  });
}

function createPlayers() {
  if (retired) return;
  // Paused ExoPlayers can retain decoders. Release survivors from Fast Refresh
  // before allocating replacements, including effects owned by an older module.
  releaseRegisteredPlayers(registeredMusicPlayers);
  releaseRegisteredPlayers(registeredSfxPlayers);
  sfxPlayers = {};
  // Match the earlier working asset path: prepare a local file for Android.
  musicPlayer = createManagedAudioPlayer(MUSIC_SOURCES[currentMusicTrack], {
    keepAudioSessionActive: true,
    updateInterval: 500,
  }, registeredMusicPlayers);
  musicPlayer.loop = true;
  musicPlayer.mixGain = quizMusicRequested ? 1 : 0;
  applyMusicVolume(musicPlayer);
  if (lobbyRequested) {
    createLobbyPlayer();
    if (!lobbyRestorePosition) fadeMusic(LOBBY_FADE_IN_MS);
  }
  registeredMusicPlayers.add(musicPlayer);
  musicStatusSubscription = musicPlayer.addListener('playbackStatusUpdate', (status) => {
    if (!status.isLoaded) return;
    syncMusicPlayback();
  });
}

export function registerTouchSoundPlayer(player) {
  if (player) releaseRegisteredPlayers(registeredTouchPlayers);
  touchSoundPlayer = player || null;
  if (touchSoundPlayer) {
    touchSoundPlayer.loop = false;
    touchSoundPlayer.volume = TOUCH_SOUND_VOLUME;
  }
  return () => {
    if (touchSoundPlayer === player) touchSoundPlayer = null;
  };
}

function createLobbyPlayer() {
  if (retired) return;
  cancelMusicFade();
  const previousPlayer = lobbyPlayer;
  lobbyPlayer = null;
  lobbySubscription?.remove();
  lobbySubscription = null;
  if (previousPlayer) {
    releaseRegisteredPlayers(new Set([previousPlayer]));
  }
  const player = createManagedAudioPlayer(MUSIC_SOURCES[lobbyTrack], {
    keepAudioSessionActive: true, updateInterval: 100,
  }, registeredMusicPlayers);
  lobbyPlayer = player;
  player.loop = false;
  player.mixGain = 0;
  player.volume = 0;
  let finished = false;
  let restoring = false;
  lobbySubscription = player.addListener('playbackStatusUpdate', status => {
    if (player !== lobbyPlayer || finished) return;
    if (status.isLoaded && lobbyRestorePosition && !restoring) {
      restoring = true;
      lobbySeeking = true;
      const position = lobbyRestorePosition;
      lobbyRestorePosition = 0;
      player.pause();
      player.seekTo(position).then(() => {
        if (player !== lobbyPlayer) return;
        lobbySeeking = false;
        if (!quizMusicRequested) fadeMusic(700);
      }).catch(error => { lobbySeeking = false; console.warn('[AUDIO] Lobby restore failed', error); });
      return;
    }
    if (status.didJustFinish && !finished && lobbyRequested && !quizMusicRequested) {
      finished = true;
      lobbyTrack = lobbyTrack === 'lobbyOne' ? 'lobbyTwo' : 'lobbyOne';
      lobbyPosition = 0;
      createLobbyPlayer();
      fadeMusic(0);
    } else if (status.isLoaded) syncMusicPlayback();
  });
}

function cancelMusicFade() {
  clearTimeout(fadeTimer);
  fadeTimer = null;
  musicFade = null;
}

function fadeMusic(duration = 700) {
  cancelMusicFade();
  const targets = [
    [musicPlayer, quizMusicRequested ? 1 : 0],
    [lobbyPlayer, lobbyRequested && !quizMusicRequested && !gameOverMusicHeld ? 1 : 0],
  ].filter(([player]) => player);
  const fade = { elapsed: 0, last: Date.now(), targets: targets.map(([player, to]) => ({ player, to, from: player.mixGain || 0 })) };
  musicFade = fade;
  const tick = () => {
    if (musicFade !== fade) return;
    const now = Date.now();
    const ready = fade.targets.every(({ player, to }) => !to || !isMusicEnabled(player)
      || (player.isLoaded !== false && (player !== lobbyPlayer || player.playing)));
    // Wait for audible playback, and avoid volume jumps after a busy JS frame.
    if (!fade.targets.some(target => target.to > 0) || (!musicSuppressed && !adMusicSuppressed && appIsActive && ready)) fade.elapsed += Math.min(now - fade.last, 50);
    fade.last = now;
    const progress = duration ? Math.min(1, fade.elapsed / duration) : 1;
    fade.targets.forEach(({ player, from, to }) => {
      player.mixGain = from + (to - from) * progress;
      applyMusicVolume(player);
    });
    if (progress === 1) {
      musicFade = null;
      fade.targets.forEach(({ player, to }) => { if (!to) player.pause(); });
      if (!lobbyRequested && lobbyPlayer) {
        lobbySubscription?.remove();
        lobbySubscription = null;
        releaseRegisteredPlayers(new Set([lobbyPlayer]));
        registeredMusicPlayers.delete(lobbyPlayer);
        lobbyPlayer = null;
      }
    }
    syncMusicPlayback();
    if (musicFade === fade) fadeTimer = setTimeout(tick, 25);
  };
  tick();
}

function syncMusicPlayback() {
  if (retired) return;
  [musicPlayer, lobbyPlayer].forEach(player => {
    if (!player || !registeredMusicPlayers.has(player)) return;
    applyMusicVolume(player);
    const wanted = player === musicPlayer ? quizMusicRequested : lobbyRequested && !quizMusicRequested && !gameOverMusicHeld;
    const fading = musicFade?.targets.some(target => target.player === player && (target.from > 0 || target.to > 0));
    if (!(player === lobbyPlayer && lobbySeeking) && !musicSuppressed && !adMusicSuppressed && isMusicEnabled(player) && appIsActive && (wanted || fading)) {
      if (!player.playing) player.play();
    } else player.pause();
  });
}

export async function startLobbyMusic() {
  if (gameOverMusicHeld) {
    const requestId = ++musicRequestId;
    gameOverMusicHeld = false;
    lobbyRequested = true;
    await initializeAudio();
    if (requestId !== musicRequestId || quizMusicRequested) return;
    if (!lobbyPlayer) createLobbyPlayer();
    fadeMusicGain(MUSIC_VOLUME, 900);
    fadeMusic(900);
    return;
  }
  if (lobbyRequested) return;
  const requestId = ++musicRequestId;
  cancelMusicFade();
  if (lobbyPlayer) {
    lobbySubscription?.remove();
    releaseRegisteredPlayers(new Set([lobbyPlayer]));
    registeredMusicPlayers.delete(lobbyPlayer);
    lobbyPlayer = null;
  }
  lobbySeeking = false;
  lobbyRestorePosition = 0;
  lobbyRequested = true;
  lobbyTrack = 'lobbyOne';
  lobbyPosition = 0;
  await initializeAudio();
  if (!lobbyRequested || requestId !== musicRequestId) return;
  if (!lobbyPlayer) createLobbyPlayer();
  fadeMusic(LOBBY_FADE_IN_MS);
}

export function resetMusicSession() {
  ++musicRequestId;
  gameOverMusicHeld = false;
  lobbySeeking = false;
  lobbyRestorePosition = 0;
  lobbyRequested = false;
  quizMusicRequested = false;
  lobbyTrack = 'lobbyOne';
  lobbyPosition = 0;
  restoreMusicVolume();
  fadeMusic(!musicSuppressed && !adMusicSuppressed && appIsActive ? 700 : 0);
}

export async function initializeAudio() {
  if (retired) return { ...preferences };
  if (initialized) return { ...preferences };
  if (initializationPromise) return initializationPromise;
  initializationPromise = (async () => {
    try {
      const stored = await AsyncStorage.getItem(AUDIO_PREFERENCES_KEY);
      if (retired) return { ...preferences };
      if (stored) {
        const saved = JSON.parse(stored);
        Object.assign(preferences, migrateAudioPreferences(saved));
        if (typeof saved.lobbyMusicEnabled !== 'boolean' || typeof saved.quizMusicEnabled !== 'boolean') {
          await AsyncStorage.setItem(AUDIO_PREFERENCES_KEY, JSON.stringify(preferences));
        }
      }
    } catch (error) {
      console.warn('[AUDIO] Failed to load saved preferences', error);
    }

    if (retired) return { ...preferences };
    try {
      await setAudioAppActive(appIsActive);
    } catch (error) {
      console.warn('[AUDIO] Failed to activate audio during initialization', error);
    }

    if (retired) return { ...preferences };
    try {
      createPlayers();
    } catch (error) {
      console.warn('[AUDIO] Failed to create audio players', error);
    } finally {
      // Do not retry initialization recursively on every tap if one optional
      // native audio operation fails. Touch playback can create its own player.
      initialized = true;
      initializationPromise = null;
    }

    syncMusicPlayback();
    notify();
    return { ...preferences };
  })();
  return initializationPromise;
}

export function getAudioPreferences() {
  return { ...preferences };
}

export function subscribeToAudioPreferences(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let preferenceWrite = Promise.resolve();
function updatePreferences(patch) {
  Object.assign(preferences, patch);
  notify();
  const snapshot = JSON.stringify(preferences);
  preferenceWrite = preferenceWrite.catch(() => {}).then(() => AsyncStorage.setItem(AUDIO_PREFERENCES_KEY, snapshot));
  return preferenceWrite;
}

export async function setSoundEffectsEnabled(enabled) {
  await initializeAudio();
  const persistPreferences = updatePreferences({ soundEffectsEnabled: Boolean(enabled) });
  if (enabled && appIsActive) await setAudioAppActive(true);
  if (!enabled) {
    Object.values(sfxPlayers).forEach((player) => player.pause());
    // A paused tutorial cue will not emit completion to release its music dip.
    const notHerePlayer = sfxPlayers[SFX.NOT_HERE_UNLOCK];
    if (notHerePlayer) fadeOutRewardMusicDip(notHerePlayer);
  }
  await persistPreferences;
}

export async function setTouchSoundsEnabled(enabled) {
  await initializeAudio();
  const touchSoundsEnabled = Boolean(enabled);
  const persistPreferences = updatePreferences({ touchSoundsEnabled });
  if (touchSoundsEnabled && appIsActive) await setAudioAppActive(true);
  await persistPreferences;
}

export async function setHapticsEnabled(enabled) {
  await initializeAudio();
  const hapticsEnabled = Boolean(enabled);
  await updatePreferences({ hapticsEnabled });
}

async function setMusicPreference(key, enabled) {
  if (!initialized) await initializeAudio();
  const persisted = updatePreferences({ [key]: Boolean(enabled) });
  // Apply mute synchronously, before storage/native session work. Pause only
  // this category; the existing player retains its track and position.
  syncMusicPlayback();
  await persisted;
}

export function setLobbyMusicEnabled(enabled) {
  return setMusicPreference('lobbyMusicEnabled', enabled);
}

export function setQuizMusicEnabled(enabled) {
  return setMusicPreference('quizMusicEnabled', enabled);
}

// Older callers of the menu control now affect lobby music only.
export const setGameMusicEnabled = setLobbyMusicEnabled;

export async function startQuizMusic() {
  const changed = !quizMusicRequested;
  const requestId = changed ? ++musicRequestId : musicRequestId;
  const returningFromGameOver = gameOverMusicHeld;
  gameOverMusicHeld = false;
  quizMusicRequested = true;
  lobbySeeking = false;
  if (changed && lobbyPlayer) lobbyPosition = lobbyPlayer.currentTime || 0;
  await initializeAudio();
  if (appIsActive) await setAudioAppActive(true);
  if (!quizMusicRequested || requestId !== musicRequestId) return;
  if (returningFromGameOver || (changed && !musicDuckTimeout && musicGain !== MUSIC_VOLUME)) fadeMusicGain(MUSIC_VOLUME, 700);
  if (changed) fadeMusic(700);
  else syncMusicPlayback();
}

// Game Over owns a silent music state until a destination requests playback.
// Leave sound effects and the existing players independent of this hold.
export function finishQuizMusic() {
  if (gameOverMusicHeld) return;
  ++musicRequestId;
  gameOverMusicHeld = true;
  quizMusicRequested = false;
  clearTimeout(musicDuckTimeout);
  clearTimeout(musicDuckFadeTimer);
  musicDuckTimeout = null;
  musicDuckFadeTimer = null;
  musicDuckEndsAt = 0;
  fadeMusic(700);
}

export async function stopQuizMusic() {
  if (gameOverMusicHeld) return;
  if (!quizMusicRequested) return;
  const requestId = ++musicRequestId;
  quizMusicRequested = false;
  restoreMusicVolume();
  cancelMusicFade();
  if (lobbyPlayer && lobbyRequested) {
    const player = lobbyPlayer;
    lobbySeeking = true;
    player.pause();
    try { await player.seekTo(lobbyPosition); }
    catch (error) { console.warn('[AUDIO] Lobby resume failed', error); }
    if (player !== lobbyPlayer || requestId !== musicRequestId) return;
    lobbySeeking = false;
    if (quizMusicRequested || !lobbyRequested) return;
  }
  fadeMusic(700);
}

const preparedCorrectPlayers = new WeakSet();
const startedSfxPlayers = new WeakSet();

export async function preloadCorrectSound() {
  await initializeAudio();
  try {
    if (!sfxPlayers[SFX.CORRECT]) {
      const player = createManagedAudioPlayer(SFX_SOURCES[SFX.CORRECT], { keepAudioSessionActive: true, updateInterval: 50 }, registeredSfxPlayers);
      player.volume = CORRECT_SFX_VOLUME;
      registeredSfxPlayers.add(player);
      sfxPlayers[SFX.CORRECT] = player;
    }
    const player = sfxPlayers[SFX.CORRECT];
    await audioPreparations.get(player);
    if (Platform.OS !== 'web' && !await waitForNativeAudio(player)) return;
    if (sfxPlayers[SFX.CORRECT] === player) preparedCorrectPlayers.add(player);
  } catch (error) { console.warn('[AUDIO] Correct cue preload failed', error); }
}

let sfxRequestId = 0;
export async function preloadStreakSound() {
  try {
    await initializeAudio();
    if (retired) return;
    const name = SFX.STREAK;
    if (!sfxPlayers[name]) {
      const player = createManagedAudioPlayer(SFX_SOURCES[name], { keepAudioSessionActive: true, updateInterval: 50 }, registeredSfxPlayers);
      player.volume = 0.187 * MASTER_VOLUME;
      registeredSfxPlayers.add(player);
      sfxPlayers[name] = player;
      sfxSubscriptions.set(player, player.addListener('playbackStatusUpdate', status => {
        if (sfxPlayers[name] !== player || !startedSfxPlayers.has(player) || !status.didJustFinish) return;
        // Retain the decoded source; prepare the next milestone between cues.
        const request = sfxRequests.get(name);
        player.pause();
        void player.seekTo(0).then(() => {
          if (sfxPlayers[name] === player && sfxRequests.get(name) === request) startedSfxPlayers.delete(player);
        }).catch(error => console.warn('[AUDIO] Failed to rewind streak cue', error));
      }));
    }
    const player = sfxPlayers[name];
    await audioPreparations.get(player);
    if (Platform.OS !== 'web') await waitForNativeAudio(player);
  } catch (error) { console.warn('[AUDIO] Streak cue preload failed', error); }
}

// Keep this one-time tutorial cue ready before the first eligible question.
// Retain its player on completion so its music dip can fade out smoothly.
export async function preloadNotHereSound() {
  try {
    await initializeAudio();
    if (retired) return;
    const name = SFX.NOT_HERE_UNLOCK;
    if (!sfxPlayers[name]) {
      const player = createManagedAudioPlayer(SFX_SOURCES[name], { keepAudioSessionActive: true, updateInterval: 50 }, registeredSfxPlayers);
      player.volume = SFX_VOLUME;
      registeredSfxPlayers.add(player);
      sfxPlayers[name] = player;
      sfxSubscriptions.set(player, player.addListener('playbackStatusUpdate', status => {
        if (sfxPlayers[name] !== player || !startedSfxPlayers.has(player)) return;
        if (status.didJustFinish) fadeOutRewardMusicDip(player);
      }));
    }
    const player = sfxPlayers[name];
    await audioPreparations.get(player);
    if (Platform.OS !== 'web') await waitForNativeAudio(player);
  } catch (error) { console.warn('[AUDIO] Not Here cue preload failed', error); }
}

function stopEffectForBreedCompletion(name) {
  // Cancel preparation/seek continuations as well as an already playing cue.
  sfxRequests.set(name, ++sfxRequestId);
  const player = sfxPlayers[name];
  if (!player) return;
  if (name === SFX.CORRECT) {
    // Keep the prepared correct-answer player for the next question.
    player.pause();
    return;
  }
  delete sfxPlayers[name];
  releaseRegisteredPlayers(new Set([player]));
}

export async function playSoundEffect(name, { wildcard = false } = {}) {
  // A prepared web cue must start inside the answer tap, before any awaits.
  // Otherwise the first play can lose browser user activation.
  const preparedCorrect = sfxPlayers[SFX.CORRECT];
  if (name === SFX.CORRECT && Platform.OS === 'web' && initialized && preparedCorrectPlayers.has(preparedCorrect)) {
    if (!preferences.soundEffectsEnabled || !appIsActive) return;
    const now = Date.now();
    if (now - (lastPlayedAt.get(name) || 0) < SFX_MIN_INTERVAL_MS) return;
    lastPlayedAt.set(name, now);
    sfxRequests.set(name, ++sfxRequestId);
    try {
      if (startedSfxPlayers.has(preparedCorrect)) {
        preparedCorrect.pause();
        void preparedCorrect.seekTo(0).catch(error => console.warn('[AUDIO] Failed to rewind correct cue', error));
      }
      preparedCorrect.volume = CORRECT_SFX_VOLUME;
      preparedCorrect.setPlaybackRate(CORRECT_SFX_PLAYBACK_RATE);
      preparedCorrect.play();
      startedSfxPlayers.add(preparedCorrect);
    } catch (error) { console.warn('[AUDIO] Failed to play correct cue', error); }
    return;
  }
  if (!initialized) await initializeAudio();
  if (audioActivationPromise) await audioActivationPromise;
  const preferenceKey = name === SFX.PAGE_TURN ? 'touchSoundsEnabled' : 'soundEffectsEnabled';
  if (!preferences[preferenceKey] || !appIsActive) return;
  if (name === SFX.STREAK && !sfxPlayers[name]) {
    await preloadStreakSound();
    if (!preferences[preferenceKey] || !appIsActive) return;
  }
  if (name === SFX.NOT_HERE_UNLOCK) {
    await preloadNotHereSound();
    if (!preferences[preferenceKey] || !appIsActive) return;
  }
  // An early answer joins source preparation without a muted playback cycle.
  if (name === SFX.CORRECT && Platform.OS === 'android') {
    await preloadCorrectSound();
    if (!preferences[preferenceKey] || !appIsActive) return;
  }
  const source = SFX_SOURCES[name];
  if (!source) return;
  // One completion cue owns its full playback, including async preparation.
  if (name === SFX.BREED_COMPLETE && sfxPlayers[name]) return;
  const now = Date.now();
  if (now - (lastPlayedAt.get(name) || 0) < SFX_MIN_INTERVAL_MS) return;
  lastPlayedAt.set(name, now);
  const requestId = ++sfxRequestId;
  sfxRequests.set(name, requestId);
  let rewardDuckPlayer = null;
  try {
    // Different effects mix independently; repeating the same cue rewinds only itself.
    if (!sfxPlayers[name]) {
      const nextPlayer = createManagedAudioPlayer(source, { keepAudioSessionActive: true, updateInterval: name === SFX.WRONG || name === SFX.PAGE_TURN || name === SFX.BREED_COMPLETE || name === SFX.DISCOVERY ? 50 : 1000 }, registeredSfxPlayers);
      nextPlayer.volume = name === SFX.WRONG ? WRONG_SFX_VOLUME : name === SFX.LEGENDARY_UNLOCK ? LEGENDARY_UNLOCK_VOLUME : name === SFX.LEVEL_UP ? LEVEL_UP_VOLUME : name === SFX.GAME_OVER ? GAME_OVER_VOLUME : name === SFX.COAT_UNLOCK ? COAT_UNLOCK_VOLUME : name === SFX.HIGH_SCORE ? HIGH_SCORE_VOLUME : name === SFX.RANK_UP ? RANK_UP_VOLUME : name === SFX.TIER_UNLOCK ? TIER_UNLOCK_VOLUME : name === SFX.BREED_COMPLETE ? BREED_COMPLETE_VOLUME : name === SFX.PAGE_TURN ? PAGE_TURN_VOLUME : name === SFX.TIMES_UP ? TIMES_UP_VOLUME : name === SFX.STREAK ? 0.187 * MASTER_VOLUME : name === SFX.CORRECT ? CORRECT_SFX_VOLUME : SFX_VOLUME;
      if (name === SFX.ALL_BREEDS_UNLOCKED) nextPlayer.volume = ALL_BREEDS_UNLOCKED_VOLUME;
      if (name === SFX.STARTER_BONUS) nextPlayer.volume = STARTER_BONUS_VOLUME;
      registeredSfxPlayers.add(nextPlayer);
      sfxPlayers[name] = nextPlayer;
      if (name !== SFX.CORRECT) {
        sfxSubscriptions.set(nextPlayer, nextPlayer.addListener('playbackStatusUpdate', status => {
          if (sfxPlayers[name] !== nextPlayer) return;
          if (!startedSfxPlayers.has(nextPlayer)) return;
          // Restore music after the opening fanfare instead of holding it down
          // for the entire eight-second clip. Keep the effect itself playing.
          if (name === SFX.BREED_COMPLETE && status.currentTime >= BREED_COMPLETE_MUSIC_DIP_SECONDS
            && rewardMusicPlayers.has(nextPlayer)) fadeOutRewardMusicDip(nextPlayer);
          if (!status.didJustFinish) return;
          // ExoPlayer emits snapshots asynchronously. An old ENDED event can
          // arrive after this player has been rewound for another tap.
          if (Platform.OS === 'android' && nextPlayer.currentStatus?.didJustFinish === false) return;
          delete sfxPlayers[name];
          releaseRegisteredPlayers(new Set([nextPlayer]));
          registeredSfxPlayers.delete(nextPlayer);
        }));
      }
    }
    const player = sfxPlayers[name];
    // A cold player starts without a source. Replacing it after play() can
    // discard the first cue, so finish attaching the asset before rewinding.
    await audioPreparations.get(player);
    if (Platform.OS !== 'web' && !await waitForNativeAudio(player)) return;
    if (requestId !== sfxRequests.get(name) || sfxPlayers[name] !== player || !preferences[preferenceKey] || !appIsActive) return;
    // A fresh cue is already at zero. Seeking before its first play
    // needlessly interrupts startup; only rewind a cue that has been played.
    // Not Here skips its opening 600 ms on first play and every replay.
    // Completion retains its original explicit pause/rewind/play sequence.
    if (name === SFX.NOT_HERE_UNLOCK || name === SFX.BREED_COMPLETE || startedSfxPlayers.has(player) || player.currentTime > 0) {
      player.pause();
      await player.seekTo(name === SFX.NOT_HERE_UNLOCK ? 0.6 : 0);
      if (Platform.OS !== 'web' && !await waitForNativeAudio(player)) return;
    }
    if (requestId !== sfxRequests.get(name) || sfxPlayers[name] !== player || !preferences[preferenceKey] || !appIsActive) return;
    // Effects own independent players, as in the original playback path.
    // A pending page turn/level-up must not dispose the completion player
    // before its first audible frame (or truncate its fanfare afterward).
    player.setPlaybackRate(name === SFX.STARTER_BONUS || name === SFX.LEADERBOARDS_UNLOCK || name === SFX.GRADUATION || name === SFX.LEGENDARY_UNLOCK || name === SFX.RANK_UP || name === SFX.LEVEL_UP || name === SFX.COAT_UNLOCK || name === SFX.ALL_BREEDS_UNLOCKED || name === SFX.DOGGYDEX_COMPLETE || name === SFX.MASTERY_STAMP || name === SFX.ULTIMATE_DOG_MASTER || name === SFX.HIGH_SCORE || name === SFX.COUNTDOWN_TICK || name === SFX.TIMER_WARNING || name === SFX.STREAK || name === SFX.PAGE_TURN || name === SFX.BREED_COMPLETE || name === SFX.DISCOVERY || name === SFX.GAME_OVER || name === SFX.TIER_UNLOCK ? 1 : name === SFX.CORRECT ? CORRECT_SFX_PLAYBACK_RATE : SFX_PLAYBACK_RATE);
    if (MUSIC_DUCK_DURATIONS[name]) duckMusic(getMusicDuckDuration(name, player.duration));
    if (name === SFX.NOT_HERE_UNLOCK) player.setPlaybackRate(1);
    if (name === SFX.BREED_COMPLETE || name === SFX.DISCOVERY || name === SFX.NOT_HERE_UNLOCK) {
      rewardDuckPlayer = player;
      // Completion's opening phrase owns the dip; discovery holds until it ends.
      setRewardMusicPlayer(player, name === SFX.BREED_COMPLETE ? 0.2 : name === SFX.NOT_HERE_UNLOCK ? 0.35 : 0.8);
    }
    if (name === SFX.TIMER_WARNING || name === SFX.COUNTDOWN_TICK) player.volume = SFX_VOLUME * 0.9;
    if (name === SFX.DISCOVERY) player.volume = SFX_VOLUME * (wildcard ? 1.15 : 1);
    if (name === SFX.CORRECT) player.volume = CORRECT_SFX_VOLUME;
    if (name === SFX.LEADERBOARDS_UNLOCK) player.volume = LEADERBOARDS_UNLOCK_VOLUME;
    if (name === SFX.BREED_COMPLETE) {
      player.muted = false;
      player.volume = BREED_COMPLETE_VOLUME;
    }
    player.play();
    startedSfxPlayers.add(player);
  } catch (error) {
    if (rewardDuckPlayer) setRewardMusicPlayer(rewardDuckPlayer, null);
    console.warn(`[AUDIO] Failed to play sound effect: ${name}`, error);
  } finally {
    // A timed-out/failed load must not leave the completion deduplication guard
    // permanently occupied. Preserve a newer request or an audible player.
    const pending = sfxPlayers[name];
    if (name === SFX.BREED_COMPLETE && requestId === sfxRequests.get(name)
      && pending && !startedSfxPlayers.has(pending)) {
      stopEffectForBreedCompletion(name);
    }
  }
}

let touchRequestId = 0;
const startedTouchPlayers = new WeakSet();
function getTouchSoundPlayer() {
  if (!touchSoundPlayer) {
    touchSoundPlayer = createManagedAudioPlayer(TOUCH_SOUND_SOURCE, {
      keepAudioSessionActive: true, updateInterval: 50,
    }, registeredTouchPlayers);
    touchSoundPlayer.loop = false;
    touchSoundPlayer.volume = TOUCH_SOUND_VOLUME;
  }
  return touchSoundPlayer;
}

export async function preloadTouchSound() {
  await initializeAudio();
  if (retired || !appIsActive || !preferences.touchSoundsEnabled) return;
  try {
    const player = getTouchSoundPlayer();
    await audioPreparations.get(player);
    if (Platform.OS !== 'web') await waitForNativeAudio(player);
  } catch (error) { console.warn('[AUDIO] Touch cue preparation failed', error); }
}

export function playTouchSound() {
  // Keep playback in the original press event whenever audio is initialized.
  // Awaiting even an already-resolved promise loses browser user activation and
  // causes mobile web/PWA playback to be rejected as autoplay.
  if (!initialized) {
    return initializeAudio().then(() => playTouchSound());
  }

  if (!preferences.touchSoundsEnabled || !appIsActive) return;
  const now = Date.now();
  if (now - lastTouchSoundAt < 70) return;
  lastTouchSoundAt = now;
  try {
    const player = getTouchSoundPlayer();
    const requestId = ++touchRequestId;
    // A hook-owned player can survive Fast Refresh and retain its old volume.
    player.loop = false;
    player.volume = TOUCH_SOUND_VOLUME;
    if (Platform.OS === 'web') {
      // Web seekTo sets currentTime synchronously. Keep play in this tap event.
      void player.seekTo(0).catch((error) => console.warn('[AUDIO] Failed to rewind touch sound', error));
      player.play();
      return;
    }

    // Start a fresh native player at its existing zero position. Rewinding a
    // cold decoder can swallow its first cue; only subsequent taps need a seek.
    return audioActivationPromise.then(async () => {
      if (!await waitForNativeAudio(player)) return false;
      if (requestId !== touchRequestId || touchSoundPlayer !== player || !preferences.touchSoundsEnabled || !appIsActive) return false;
      if (startedTouchPlayers.has(player) || player.currentTime > 0) {
        player.pause();
        await player.seekTo(0);
        if (!await waitForNativeAudio(player)) return false;
      }
      return true;
    })
      .then(ready => {
        if (ready && requestId === touchRequestId && touchSoundPlayer === player && preferences.touchSoundsEnabled && appIsActive) {
          player.play();
          startedTouchPlayers.add(player);
        }
      })
      .catch((error) => console.warn('[AUDIO] Failed to rewind touch sound', error));
  } catch (error) {
    console.warn('[AUDIO] Failed to play touch sound', error);
  }
}

export async function triggerHaptic(type) {
  await initializeAudio();
  if (!preferences.hapticsEnabled || !appIsActive || Platform.OS === 'web') return;
  try {
    if (type === HAPTIC.SUCCESS) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (type === HAPTIC.RANK_UNLOCK) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } else {
      const style = type === HAPTIC.HEAVY
        ? Haptics.ImpactFeedbackStyle.Heavy
        : type === HAPTIC.MEDIUM
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light;
      await Haptics.impactAsync(style);
    }
  } catch (error) {
    console.warn(`[HAPTICS] Failed to trigger feedback: ${type}`, error);
  }
}

export function setAudioAppActive(active) {
  appIsActive = Boolean(active);
  // Serialize native activation so a delayed background request cannot finish
  // after a foreground request and leave the entire audio subsystem disabled.
  audioActivationPromise = audioActivationPromise.then(async () => {
    if (retired) return;
    try {
      // Reapply on foreground/quiz entry, not just once per JS module lifetime.
      // The Expo Go host or an interrupted session may have changed the mode.
      if (appIsActive) {
        try {
          await setAudioModeAsync(GAME_AUDIO_MODE);
        } catch (error) {
          console.warn('[AUDIO] Failed to configure audio mode; still restoring activation', error);
        }
      }
      if (retired) return;
      await setIsAudioActiveAsync(appIsActive);
      syncMusicPlayback();
    } catch (error) {
      console.warn('[AUDIO] Failed to update app audio state', error);
    }
  });
  return audioActivationPromise;
}

export function shutdownAudio({ preserveMusicRequest = false } = {}) {
  ++musicRequestId;
  lobbySeeking = false;
  lobbyRestorePosition = preserveMusicRequest && lobbyRequested ? (quizMusicRequested ? lobbyPosition : lobbyPlayer?.currentTime || 0) : 0;
  cancelMusicFade();
  if (!preserveMusicRequest) {
    gameOverMusicHeld = false;
    quizMusicRequested = false;
    lobbyRequested = false;
    lobbyTrack = 'lobbyOne';
    lobbyPosition = 0;
  }
  lobbySubscription?.remove();
  lobbySubscription = null;
  lobbyPlayer = null;
  restoreMusicVolume();
  musicStatusSubscription?.remove();
  musicStatusSubscription = null;
  releaseRegisteredPlayers(registeredMusicPlayers);
  releaseRegisteredPlayers(registeredSfxPlayers);
  if (registeredTouchPlayers.has(touchSoundPlayer)) touchSoundPlayer = null;
  releaseRegisteredPlayers(registeredTouchPlayers);
  musicPlayer = null;
  sfxPlayers = {};
  initialized = false;
}

// Fast Refresh must also cancel the old module's timer and completion listener.
// The native-player registry alone cannot invalidate callbacks from that module.
globalThis.__doggyDexMusicCleanup?.();
globalThis.__doggyDexMusicCleanup = () => {
  // Fast Refresh cannot cancel promises already awaiting storage/native audio.
  // Retire this instance so those continuations cannot recreate old players.
  retired = true;
  ++musicRequestId;
  cancelMusicFade();
  restoreMusicVolume();
  musicStatusSubscription?.remove();
  lobbySubscription?.remove();
  releaseRegisteredPlayers(registeredMusicPlayers);
  musicPlayer = null;
  lobbyPlayer = null;
};
