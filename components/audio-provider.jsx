import { auth } from '@/lib/firebase-services';
import { onAuthStateChanged } from 'firebase/auth';
import { usePathname } from 'expo-router';
import { resetMusicSession, setMusicSuppressed, initializeAudio, registerTouchSoundPlayer, setAudioAppActive, shutdownAudio } from '@/lib/audio-manager';
import { useAudioPlayer } from 'expo-audio';
import { useEffect } from 'react';
import { AppState } from 'react-native';

const TOUCH_SOUND_SOURCE = require('../assets/audio/sfx/touch.mp3');

export function AudioProvider() {
  const pathname = usePathname();
  useEffect(() => {
    setMusicSuppressed(['/login', '/signup', '/verify-email', '/oauthredirect', '/forgot-password', '/reset-password'].includes(pathname));
  }, [pathname]);
  useEffect(() => {
    let previousUid = auth.currentUser?.uid;
    return onAuthStateChanged(auth, user => {
      if (!user || (previousUid && previousUid !== user.uid)) resetMusicSession();
      previousUid = user?.uid;
    });
  }, []);
  const touchSoundPlayer = useAudioPlayer(TOUCH_SOUND_SOURCE, {
    // Resolve the bundled cue to a local file before native playback.
    downloadFirst: true,
    keepAudioSessionActive: true,
    updateInterval: 50,
  });
  useEffect(() => registerTouchSoundPlayer(touchSoundPlayer), [touchSoundPlayer]);

  useEffect(() => {
    touchSoundPlayer.loop = false;
  }, [touchSoundPlayer]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAudioAppActive(state === 'active');
    });
    // Refresh/remount may happen after the native session was disabled, without
    // another AppState event. Restore the current state before initializing.
    setAudioAppActive(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
    initializeAudio();
    return () => {
      subscription.remove();
      // The quiz owns playback intent; rebuilding audio must not discard it.
      shutdownAudio({ preserveMusicRequest: true });
    };
  }, []);

  return null;
}
