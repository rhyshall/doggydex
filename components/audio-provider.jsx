import { auth } from '@/lib/firebase-services';
import { onAuthStateChanged } from 'firebase/auth';
import { usePathname } from 'expo-router';
import { resetMusicSession, setMusicSuppressed, preloadTouchSound, setAudioAppActive, shutdownAudio } from '@/lib/audio-manager';
import { useEffect } from 'react';
import { AppState } from 'react-native';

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
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAudioAppActive(state === 'active');
    });
    // Refresh/remount may happen after the native session was disabled, without
    // another AppState event. Restore the current state before initializing.
    setAudioAppActive(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
    // The manager owns both source loading and playback. A tap during loading
    // waits for this exact player instead of racing a hook's delayed replace().
    void preloadTouchSound();
    return () => {
      subscription.remove();
      // The quiz owns playback intent; rebuilding audio must not discard it.
      shutdownAudio({ preserveMusicRequest: true });
    };
  }, []);

  return null;
}
