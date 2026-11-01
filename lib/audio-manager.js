import { Asset } from 'expo-asset';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const AUDIO_PREFERENCES_KEY = 'doggydex.audio.preferences.v1';
const MUSIC_VOLUME = 0.32;
const DUCKED_MUSIC_VOLUME = 0.14;
const SFX_VOLUME = 0.2;
const CORRECT_SFX_VOLUME = 0.14;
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
  gameMusicEnabled: true,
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
Object.entries(DEFAULT_PREFERENCES).forEach(([key, value]) => {
  if (typeof preferences[key] !== 'boolean') preferences[key] = value;
});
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
  BREED_COMPLETE: 'breedComplete',
  DOGGYDEX_COMPLETE: 'doggydexComplete',
  MASTERY_STAMP: 'masteryStamp',
  ULTIMATE_DOG_MASTER: 'ultimateDogMaster',
  LEVEL_UP: 'levelUp',
  TIER_UNLOCK: 'tierUnlock',
  RANK_UNLOCK: 'rankUnlock',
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
  quiz: require('../assets/audio/music/quiz_adventure.mp3'),
};

const MUSIC_DUCK_DURATIONS = {
  [SFX.DISCOVERY]: 1250,
  [SFX.BREED_COMPLETE]: 2500,
  [SFX.DOGGYDEX_COMPLETE]: 4500,
  [SFX.MASTERY_STAMP]: 1000,
  [SFX.ULTIMATE_DOG_MASTER]: 6600,
  [SFX.LEVEL_UP]: 920,
  [SFX.TIER_UNLOCK]: 1650,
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
  [SFX.BREED_COMPLETE]: require('../assets/audio/sfx/breed_complete.mp3'),
  [SFX.DOGGYDEX_COMPLETE]: require('../assets/audio/sfx/doggydex_complete.mp3'),
  [SFX.MASTERY_STAMP]: require('../assets/audio/sfx/mastery_stamp.mp3'),
  [SFX.ULTIMATE_DOG_MASTER]: require('../assets/audio/sfx/ultimate_dog_master.mp3'),
  [SFX.LEVEL_UP]: require('../assets/audio/sfx/level_up.mp3'),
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
let musicDuckTimeout = null;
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
  registeredMusicPlayers.forEach((player) => {
    try {
      player.volume = volume;
    } catch {
      registeredMusicPlayers.delete(player);
    }
  });
}

function restoreMusicVolume() {
  if (musicDuckTimeout) clearTimeout(musicDuckTimeout);
  musicDuckTimeout = null;
  setRegisteredMusicVolume(MUSIC_VOLUME);
}

function duckMusic(duration) {
  if (!quizMusicRequested || !preferences.gameMusicEnabled) return;
  if (musicDuckTimeout) clearTimeout(musicDuckTimeout);
  setRegisteredMusicVolume(DUCKED_MUSIC_VOLUME);
  musicDuckTimeout = setTimeout(restoreMusicVolume, duration + 120);
}

function releaseRegisteredPlayers(players) {
  players.forEach((player) => {
    sfxSubscriptions.get(player)?.remove();
    sfxSubscriptions.delete(player);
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
  Promise.resolve().then(async () => {
    const asset = Asset.fromModule(source);
    await asset.downloadAsync();
    if (!registry.has(player)) return;
    player.replace({ uri: asset.localUri || asset.uri });
  }).catch(error => {
    if (registry.has(player)) console.warn('[AUDIO] Failed to prepare local audio asset', error);
  });
  return player;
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
  musicPlayer.volume = MUSIC_VOLUME;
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

function syncMusicPlayback() {
  if (!musicPlayer) return;
  if (quizMusicRequested && preferences.gameMusicEnabled && appIsActive) {
    // Expo can queue play while a bundled asset is loading. Waiting for
    // `isLoaded` here can deadlock on Android because status delivery may not
    // begin until playback has first been requested.
    if (!musicPlayer.playing) {
      try {
        musicPlayer.play();
      } catch (error) {
        console.warn('[AUDIO] Failed to start quiz music', error);
      }
    }
  } else {
    if (musicPlayer.playing) musicPlayer.pause();
  }
}

export async function initializeAudio() {
  if (initialized) return { ...preferences };
  if (initializationPromise) return initializationPromise;
  initializationPromise = (async () => {
    try {
      const stored = await AsyncStorage.getItem(AUDIO_PREFERENCES_KEY);
      if (stored) Object.assign(preferences, JSON.parse(stored));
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

function updatePreferences(patch) {
  Object.assign(preferences, patch);
  notify();
  return AsyncStorage.setItem(AUDIO_PREFERENCES_KEY, JSON.stringify(preferences));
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

export async function setGameMusicEnabled(enabled) {
  await initializeAudio();
  const gameMusicEnabled = Boolean(enabled);
  const persistPreferences = updatePreferences({ gameMusicEnabled });
  if (gameMusicEnabled) {
    if (appIsActive) await setAudioAppActive(true);
    syncMusicPlayback();
  } else {
    // Do not rely on `playing`; its value can lag behind Android's native player.
    // Pause every player retained across development Fast Refreshes.
    registeredMusicPlayers.forEach((player) => {
      try {
        player.pause();
      } catch {
        registeredMusicPlayers.delete(player);
      }
    });
  }
  if (__DEV__) console.log('[AUDIO] Game music changed', {
    enabled: gameMusicEnabled,
    managedPlayers: registeredMusicPlayers.size,
  });
  await persistPreferences;
}

export async function startQuizMusic() {
  quizMusicRequested = true;
  await initializeAudio();
  // Expo Go can change the shared native session without remounting this module.
  if (appIsActive) await setAudioAppActive(true);
  syncMusicPlayback();
}

export function stopQuizMusic() {
  quizMusicRequested = false;
  restoreMusicVolume();
  registeredMusicPlayers.forEach((player) => {
    try {
      player.pause();
    } catch {
      registeredMusicPlayers.delete(player);
    }
  });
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
      nextPlayer.volume = name === SFX.PAGE_TURN ? PAGE_TURN_VOLUME : name === SFX.TIMES_UP ? TIMES_UP_VOLUME : name === SFX.STREAK ? 0.17 : name === SFX.CORRECT ? CORRECT_SFX_VOLUME : SFX_VOLUME;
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
    if (MUSIC_DUCK_DURATIONS[name]) duckMusic(MUSIC_DUCK_DURATIONS[name]);
    player.pause();
    await player.seekTo(0);
    if (requestId !== sfxRequests.get(name) || sfxPlayers[name] !== player || !preferences[preferenceKey] || !appIsActive) return;
    player.setPlaybackRate(name === SFX.DOGGYDEX_COMPLETE || name === SFX.MASTERY_STAMP || name === SFX.ULTIMATE_DOG_MASTER || name === SFX.HIGH_SCORE || name === SFX.COUNTDOWN_TICK || name === SFX.TIMER_WARNING || name === SFX.STREAK || name === SFX.PAGE_TURN || name === SFX.BREED_COMPLETE || name === SFX.DISCOVERY || name === SFX.GAME_OVER || name === SFX.TIER_UNLOCK ? 1 : name === SFX.CORRECT ? CORRECT_SFX_PLAYBACK_RATE : SFX_PLAYBACK_RATE);
    player.play();
  } catch (error) {
    console.warn(`[AUDIO] Failed to play sound effect: ${name}`, error);
  }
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
    if (!touchSoundPlayer) {
      touchSoundPlayer = createManagedAudioPlayer(TOUCH_SOUND_SOURCE, {
        keepAudioSessionActive: true,
        updateInterval: 50,
      }, registeredTouchPlayers);
    }
    const player = touchSoundPlayer;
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
    player.pause();
    return audioActivationPromise.then(() => player.seekTo(0))
      .then(() => {
        if (touchSoundPlayer === player && preferences.touchSoundsEnabled && appIsActive) player.play();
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
  if (!preserveMusicRequest) quizMusicRequested = false;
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
