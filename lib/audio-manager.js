import { Asset } from 'expo-asset';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const AUDIO_PREFERENCES_KEY = 'doggydex.audio.preferences.v1';
const MUSIC_VOLUME = 0.32;
// Target 0.17 for normal lobby playback, preserving fade and duck envelopes.
const LOBBY_MUSIC_TRIM = 0.17 / MUSIC_VOLUME;
const QUIZ_MUSIC_TRIM = 1.05;
const DUCKED_MUSIC_VOLUME = 0.14;
const QUIZ_DUCKED_MUSIC_VOLUME = 0.1;
const SFX_VOLUME = 0.2;
const BREED_COMPLETE_VOLUME = SFX_VOLUME * 1.15;
const TIER_UNLOCK_VOLUME = SFX_VOLUME * 1.33;
const RANK_UP_VOLUME = SFX_VOLUME * 1.3;
const CORRECT_SFX_VOLUME = 0.126;
const TIMES_UP_VOLUME = 0.45;
const SFX_PLAYBACK_RATE = 0.82;
const CORRECT_SFX_PLAYBACK_RATE = 1;
const SFX_MIN_INTERVAL_MS = 100;
const TOUCH_SOUND_VOLUME = 0.08;
const PAGE_TURN_VOLUME = 0.28;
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
  WRONG: 'wrong',
  TIMES_UP: 'timesUp',
  TIMER_WARNING: 'timerWarning',
  COUNTDOWN_TICK: 'countdownTick',
  PAGE_TURN: 'pageTurn',
  DISCOVERY: 'discovery',
  COAT_UNLOCK: 'coatUnlock',
  BREED_COMPLETE: 'breedComplete',
  DOGGYDEX_COMPLETE: 'doggydexComplete',
  ALL_BREEDS_UNLOCKED: 'allBreedsUnlocked',
  MASTERY_STAMP: 'masteryStamp',
  ULTIMATE_DOG_MASTER: 'ultimateDogMaster',
  LEVEL_UP: 'levelUp',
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
  [SFX.DISCOVERY]: 1000,
  [SFX.BREED_COMPLETE]: 2500,
  [SFX.DOGGYDEX_COMPLETE]: 4500,
  [SFX.ALL_BREEDS_UNLOCKED]: 4500,
  [SFX.MASTERY_STAMP]: 1000,
  [SFX.ULTIMATE_DOG_MASTER]: 6600,
  [SFX.LEVEL_UP]: 920,
  [SFX.TIER_UNLOCK]: 1650,
  [SFX.RANK_UP]: 2000,
  [SFX.HIGH_SCORE]: 1800,
};

const SFX_SOURCES = {
  [SFX.STREAK]: require('../assets/audio/sfx/streak.mp3'),
  [SFX.CORRECT]: require('../assets/audio/sfx/correct.mp3'),
  [SFX.WRONG]: require('../assets/audio/sfx/wrong.mp3'),
  [SFX.TIMES_UP]: require('../assets/audio/sfx/wrong.mp3'),
  [SFX.TIMER_WARNING]: require('../assets/audio/sfx/timer_warning.mp3'),
  [SFX.COUNTDOWN_TICK]: require('../assets/audio/sfx/countdown_tick.mp3'),
  [SFX.PAGE_TURN]: require('../assets/audio/sfx/page_turn.mp3'),
  [SFX.DISCOVERY]: require('../assets/audio/sfx/discovery.mp3'),
  [SFX.COAT_UNLOCK]: require('../assets/audio/sfx/coat_unlocked.mp3'),
  [SFX.BREED_COMPLETE]: require('../assets/audio/sfx/breed_complete.mp3'),
  [SFX.DOGGYDEX_COMPLETE]: require('../assets/audio/sfx/doggydex_complete.mp3'),
  [SFX.ALL_BREEDS_UNLOCKED]: require('../assets/audio/sfx/doggydex_complete.mp3'),
  [SFX.MASTERY_STAMP]: require('../assets/audio/sfx/mastery_stamp.mp3'),
  [SFX.ULTIMATE_DOG_MASTER]: require('../assets/audio/sfx/ultimate_dog_master.mp3'),
  [SFX.LEVEL_UP]: require('../assets/audio/sfx/level_up.mp3'),
  [SFX.RANK_UP]: require('../assets/audio/sfx/rank_up.mp3'),
  [SFX.TIER_UNLOCK]: require('../assets/audio/sfx/tier_unlock.mp3'),
  // Rank celebrations keep their visuals/haptics but no longer play the slow
  // ascending cue. Leave this event unmapped so existing callers stay silent.
  [SFX.GAME_OVER]: require('../assets/audio/sfx/game_over.mp3'),
  [SFX.HIGH_SCORE]: require('../assets/audio/sfx/high_score_voice.mp3'),
};

const TOUCH_SOUND_SOURCE = require('../assets/audio/sfx/touch.mp3');

let initialized = false;
let initializationPromise = null;
let musicPlayer = null;
let musicStatusSubscription = null;
let currentMusicTrack = 'quiz';
let quizMusicRequested = false;
let lobbyPlayer = null;
let lobbySubscription = null;
let lobbyTrack = 'lobbyOne';
let lobbyRequested = false;
let lobbyPosition = 0;
let musicFade = null;
let fadeTimer = null;
let musicGain = MUSIC_VOLUME;
let musicSuppressed = false;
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
  player.volume = (player.mixGain || 0) * musicGain
    * (player === lobbyPlayer ? LOBBY_MUSIC_TRIM : QUIZ_MUSIC_TRIM) * (isMusicEnabled(player) ? 1 : 0);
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

function duckMusic(duration) {
  if (!quizMusicRequested && !lobbyRequested) return;
  if (musicDuckTimeout) clearTimeout(musicDuckTimeout);
  // Compensate for quiz trim so the audible player's volume reaches 0.1.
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
      if (status.isLoaded) finish(true);
    });
    if (isReady()) finish(true);
  });
}

function createPlayers() {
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
    if (!lobbyRestorePosition) fadeMusic(1000);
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
    [lobbyPlayer, lobbyRequested && !quizMusicRequested ? 1 : 0],
  ].filter(([player]) => player);
  const fade = { elapsed: 0, last: Date.now(), targets: targets.map(([player, to]) => ({ player, to, from: player.mixGain || 0 })) };
  musicFade = fade;
  const tick = () => {
    if (musicFade !== fade) return;
    const now = Date.now();
    const ready = fade.targets.every(({ player, to }) => !to || !isMusicEnabled(player) || player.isLoaded !== false);
    if (!fade.targets.some(target => target.to > 0) || (!musicSuppressed && appIsActive && ready)) fade.elapsed += now - fade.last;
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
  [musicPlayer, lobbyPlayer].forEach(player => {
    if (!player || !registeredMusicPlayers.has(player)) return;
    applyMusicVolume(player);
    const wanted = player === musicPlayer ? quizMusicRequested : lobbyRequested && !quizMusicRequested;
    const fading = musicFade?.targets.some(target => target.player === player && (target.from > 0 || target.to > 0));
    if (!(player === lobbyPlayer && lobbySeeking) && !musicSuppressed && isMusicEnabled(player) && appIsActive && (wanted || fading)) {
      if (!player.playing) player.play();
    } else player.pause();
  });
}

export async function startLobbyMusic() {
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
  fadeMusic(1000);
}

export function resetMusicSession() {
  ++musicRequestId;
  lobbySeeking = false;
  lobbyRestorePosition = 0;
  lobbyRequested = false;
  quizMusicRequested = false;
  lobbyTrack = 'lobbyOne';
  lobbyPosition = 0;
  restoreMusicVolume();
  fadeMusic(!musicSuppressed && appIsActive ? 700 : 0);
}

export async function initializeAudio() {
  if (initialized) return { ...preferences };
  if (initializationPromise) return initializationPromise;
  initializationPromise = (async () => {
    try {
      const stored = await AsyncStorage.getItem(AUDIO_PREFERENCES_KEY);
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

    try {
      await setAudioAppActive(appIsActive);
    } catch (error) {
      console.warn('[AUDIO] Failed to activate audio during initialization', error);
    }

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
  }
  if (__DEV__) console.log('[AUDIO] Sound effects changed', { enabled: Boolean(enabled) });
  await persistPreferences;
}

export async function setTouchSoundsEnabled(enabled) {
  await initializeAudio();
  const touchSoundsEnabled = Boolean(enabled);
  const persistPreferences = updatePreferences({ touchSoundsEnabled });
  if (touchSoundsEnabled && appIsActive) await setAudioAppActive(true);
  if (__DEV__) console.log('[AUDIO] Touch sounds changed', { enabled: touchSoundsEnabled });
  await persistPreferences;
}

export async function setHapticsEnabled(enabled) {
  await initializeAudio();
  const hapticsEnabled = Boolean(enabled);
  await updatePreferences({ hapticsEnabled });
  if (__DEV__) console.log('[HAPTICS] Preference changed', { enabled: hapticsEnabled });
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
  quizMusicRequested = true;
  lobbySeeking = false;
  if (changed && lobbyPlayer) lobbyPosition = lobbyPlayer.currentTime || 0;
  await initializeAudio();
  if (appIsActive) await setAudioAppActive(true);
  if (!quizMusicRequested || requestId !== musicRequestId) return;
  if (changed) fadeMusic(700);
  else syncMusicPlayback();
}

export async function stopQuizMusic() {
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

export async function preloadCorrectSound() {
  await initializeAudio();
  if (sfxPlayers[SFX.CORRECT]) return;
  try {
    const player = createManagedAudioPlayer(SFX_SOURCES[SFX.CORRECT], { keepAudioSessionActive: true, updateInterval: 1000 }, registeredSfxPlayers);
    player.volume = CORRECT_SFX_VOLUME;
    registeredSfxPlayers.add(player);
    sfxPlayers[SFX.CORRECT] = player;
  } catch (error) { console.warn('[AUDIO] Correct cue preload failed', error); }
}

let sfxRequestId = 0;
export async function playSoundEffect(name) {
  if (!initialized) await initializeAudio();
  if (audioActivationPromise) await audioActivationPromise;
  const preferenceKey = name === SFX.PAGE_TURN ? 'touchSoundsEnabled' : 'soundEffectsEnabled';
  if (!preferences[preferenceKey] || !appIsActive) return;
  const source = SFX_SOURCES[name];
  if (!source) return;
  const now = Date.now();
  if (now - (lastPlayedAt.get(name) || 0) < SFX_MIN_INTERVAL_MS) return;
  lastPlayedAt.set(name, now);
  const requestId = ++sfxRequestId;
  sfxRequests.set(name, requestId);
  try {
    // Different effects mix independently; repeating the same cue rewinds only itself.
    if (!sfxPlayers[name]) {
      const nextPlayer = createManagedAudioPlayer(source, { keepAudioSessionActive: true, updateInterval: 1000 }, registeredSfxPlayers);
      nextPlayer.volume = name === SFX.RANK_UP ? RANK_UP_VOLUME : name === SFX.TIER_UNLOCK ? TIER_UNLOCK_VOLUME : name === SFX.BREED_COMPLETE ? BREED_COMPLETE_VOLUME : name === SFX.PAGE_TURN ? PAGE_TURN_VOLUME : name === SFX.TIMES_UP ? TIMES_UP_VOLUME : name === SFX.STREAK ? 0.17 : name === SFX.CORRECT ? CORRECT_SFX_VOLUME : SFX_VOLUME;
      registeredSfxPlayers.add(nextPlayer);
      sfxPlayers[name] = nextPlayer;
      if (name !== SFX.CORRECT) {
        sfxSubscriptions.set(nextPlayer, nextPlayer.addListener('playbackStatusUpdate', status => {
          if (!status.didJustFinish || sfxPlayers[name] !== nextPlayer) return;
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
    player.pause();
    await player.seekTo(0);
    if (requestId !== sfxRequests.get(name) || sfxPlayers[name] !== player || !preferences[preferenceKey] || !appIsActive) return;
    player.setPlaybackRate(name === SFX.RANK_UP || name === SFX.LEVEL_UP || name === SFX.COAT_UNLOCK || name === SFX.ALL_BREEDS_UNLOCKED || name === SFX.DOGGYDEX_COMPLETE || name === SFX.MASTERY_STAMP || name === SFX.ULTIMATE_DOG_MASTER || name === SFX.HIGH_SCORE || name === SFX.COUNTDOWN_TICK || name === SFX.TIMER_WARNING || name === SFX.STREAK || name === SFX.PAGE_TURN || name === SFX.BREED_COMPLETE || name === SFX.DISCOVERY || name === SFX.GAME_OVER || name === SFX.TIER_UNLOCK ? 1 : name === SFX.CORRECT ? CORRECT_SFX_PLAYBACK_RATE : SFX_PLAYBACK_RATE);
    if (MUSIC_DUCK_DURATIONS[name]) duckMusic(Math.max(MUSIC_DUCK_DURATIONS[name], (player.duration || 0) * 1000));
    player.play();
  } catch (error) {
    console.warn(`[AUDIO] Failed to play sound effect: ${name}`, error);
  }
}

let touchRequestId = 0;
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
    if (!touchSoundPlayer) {
      touchSoundPlayer = createManagedAudioPlayer(TOUCH_SOUND_SOURCE, {
        keepAudioSessionActive: true,
        updateInterval: 50,
      }, registeredTouchPlayers);
    }
    const player = touchSoundPlayer;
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

    // Native players remain positioned at the end after a one-shot clip. Always
    // rewind first or subsequent button presses can be silent.
    return audioActivationPromise.then(async () => {
      if (!await waitForNativeAudio(player)) return false;
      if (requestId !== touchRequestId || touchSoundPlayer !== player || !preferences.touchSoundsEnabled || !appIsActive) return false;
      player.pause();
      await player.seekTo(0);
      return true;
    })
      .then(ready => {
        if (ready && requestId === touchRequestId && touchSoundPlayer === player && preferences.touchSoundsEnabled && appIsActive) player.play();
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
  ++musicRequestId;
  cancelMusicFade();
  restoreMusicVolume();
  musicStatusSubscription?.remove();
  lobbySubscription?.remove();
  releaseRegisteredPlayers(registeredMusicPlayers);
  musicPlayer = null;
  lobbyPlayer = null;
};
