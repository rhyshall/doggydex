import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const AUDIO_PREFERENCES_KEY = 'doggydex.audio.preferences.v1';
const MUSIC_VOLUME = 0.58;
const DUCKED_MUSIC_VOLUME = 0.2;
const SFX_VOLUME = 0.4;
const SFX_PLAYBACK_RATE = 0.82;
const CORRECT_SFX_PLAYBACK_RATE = 0.65;
const SFX_MIN_INTERVAL_MS = 100;
const TOUCH_SOUND_VOLUME = 0.5;
const GLOBAL_MUSIC_PLAYERS_KEY = '__doggyDexMusicPlayers';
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
const preferences = globalThis[GLOBAL_FEEDBACK_PREFERENCES_KEY]
  || (globalThis[GLOBAL_FEEDBACK_PREFERENCES_KEY] = { ...DEFAULT_PREFERENCES });
Object.entries(DEFAULT_PREFERENCES).forEach(([key, value]) => {
  if (typeof preferences[key] !== 'boolean') preferences[key] = value;
});
const listeners = globalThis[GLOBAL_FEEDBACK_LISTENERS_KEY]
  || (globalThis[GLOBAL_FEEDBACK_LISTENERS_KEY] = new Set());

export const SFX = Object.freeze({
  CORRECT: 'correct',
  WRONG: 'wrong',
  DISCOVERY: 'discovery',
  BREED_COMPLETE: 'breedComplete',
  LEVEL_UP: 'levelUp',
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
  [SFX.LEVEL_UP]: 1350,
  [SFX.RANK_UNLOCK]: 2500,
  [SFX.HIGH_SCORE]: 1800,
};

const SFX_SOURCES = {
  [SFX.CORRECT]: require('../assets/audio/sfx/correct.mp3'),
  [SFX.WRONG]: require('../assets/audio/sfx/wrong.mp3'),
  [SFX.DISCOVERY]: require('../assets/audio/sfx/discovery.mp3'),
  [SFX.BREED_COMPLETE]: require('../assets/audio/sfx/breed_complete.mp3'),
  [SFX.LEVEL_UP]: require('../assets/audio/sfx/level_up.mp3'),
  [SFX.RANK_UNLOCK]: require('../assets/audio/sfx/rank_unlock.mp3'),
  [SFX.GAME_OVER]: require('../assets/audio/sfx/game_over.mp3'),
  [SFX.HIGH_SCORE]: require('../assets/audio/sfx/high_score.mp3'),
};

const TOUCH_SOUND_SOURCE = require('../assets/audio/sfx/touch.mp3');

let initialized = false;
let initializationPromise = null;
let musicPlayer = null;
let musicStatusSubscription = null;
let musicReadyLogged = false;
let currentMusicTrack = 'quiz';
let quizMusicRequested = false;
let musicDuckTimeout = null;
let sfxPlayers = {};
let activeSfxPlayer = null;
let touchSoundPlayer = null;
let appIsActive = true;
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

function createPlayers() {
  registeredMusicPlayers.forEach((player) => {
    try {
      player.pause();
    } catch {
      registeredMusicPlayers.delete(player);
    }
  });
  musicPlayer = createAudioPlayer(MUSIC_SOURCES[currentMusicTrack], {
    downloadFirst: true,
    updateInterval: 500,
  });
  musicPlayer.loop = true;
  musicPlayer.volume = MUSIC_VOLUME;
  registeredMusicPlayers.add(musicPlayer);
  musicStatusSubscription = musicPlayer.addListener('playbackStatusUpdate', (status) => {
    if (!status.isLoaded) return;
    if (__DEV__ && status.duration > 0 && !musicReadyLogged) {
      musicReadyLogged = true;
      console.log('[AUDIO] Quiz adventure theme ready', { duration: status.duration, volume: MUSIC_VOLUME });
    }
    syncMusicPlayback();
  });
  sfxPlayers = Object.fromEntries(Object.entries(SFX_SOURCES).map(([key, source]) => {
    const player = createAudioPlayer(source, { downloadFirst: true, updateInterval: 1000 });
    player.volume = SFX_VOLUME;
    return [key, player];
  }));
}

export function registerTouchSoundPlayer(player) {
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
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
        // Avoid Android audio-focus denial in Expo Go/dev clients. This mode is
        // recommended by expo-audio for UI feedback and short effects, and it
        // still permits the quiz music player to run alongside system audio.
        interruptionMode: 'mixWithOthers',
      });
    } catch (error) {
      console.warn('[AUDIO] Failed to configure audio mode', error);
    }

    try {
      await setIsAudioActiveAsync(appIsActive);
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
  if (!enabled) {
    Object.values(sfxPlayers).forEach((player) => player.pause());
    activeSfxPlayer = null;
  }
  if (__DEV__) console.log('[AUDIO] Sound effects changed', { enabled: Boolean(enabled) });
  await persistPreferences;
}

export async function setTouchSoundsEnabled(enabled) {
  await initializeAudio();
  const touchSoundsEnabled = Boolean(enabled);
  const persistPreferences = updatePreferences({ touchSoundsEnabled });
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
  if (__DEV__) console.log('[AUDIO] Quiz music requested', {
    enabled: preferences.gameMusicEnabled,
    loaded: musicPlayer?.isLoaded,
    appIsActive,
  });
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

export async function playSoundEffect(name) {
  await initializeAudio();
  if (!preferences.soundEffectsEnabled || !appIsActive) return;
  const player = sfxPlayers[name];
  if (!player) return;
  const now = Date.now();
  if (now - (lastPlayedAt.get(name) || 0) < SFX_MIN_INTERVAL_MS) return;
  lastPlayedAt.set(name, now);
  try {
    if (MUSIC_DUCK_DURATIONS[name]) duckMusic(MUSIC_DUCK_DURATIONS[name]);
    if (activeSfxPlayer && activeSfxPlayer !== player) activeSfxPlayer.pause();
    player.pause();
    await player.seekTo(0);
    player.setPlaybackRate(name === SFX.CORRECT ? CORRECT_SFX_PLAYBACK_RATE : SFX_PLAYBACK_RATE);
    player.play();
    activeSfxPlayer = player;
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
      touchSoundPlayer = createAudioPlayer(TOUCH_SOUND_SOURCE, {
        downloadFirst: false,
        keepAudioSessionActive: true,
        updateInterval: 50,
      });
      touchSoundPlayer.loop = false;
      touchSoundPlayer.volume = TOUCH_SOUND_VOLUME;
    }
    if (Platform.OS === 'web') {
      if (touchSoundPlayer.playing) void touchSoundPlayer.seekTo(0);
      touchSoundPlayer.play();
      return;
    }

    // Native players remain positioned at the end after a one-shot clip. Always
    // rewind first or subsequent button presses can be silent.
    touchSoundPlayer.pause();
    void touchSoundPlayer.seekTo(0)
      .then(() => touchSoundPlayer?.play())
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

export async function setAudioAppActive(active) {
  appIsActive = Boolean(active);
  try {
    await setIsAudioActiveAsync(appIsActive);
    syncMusicPlayback();
  } catch (error) {
    console.warn('[AUDIO] Failed to update app audio state', error);
  }
}

export function shutdownAudio() {
  quizMusicRequested = false;
  restoreMusicVolume();
  musicStatusSubscription?.remove();
  musicStatusSubscription = null;
  if (musicPlayer) {
    registeredMusicPlayers.delete(musicPlayer);
    musicPlayer.remove();
  }
  Object.values(sfxPlayers).forEach((player) => player.remove());
  musicPlayer = null;
  musicReadyLogged = false;
  sfxPlayers = {};
  activeSfxPlayer = null;
  initialized = false;
}
