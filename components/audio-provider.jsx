import { initializeAudio, registerTouchSoundPlayer, setAudioAppActive, shutdownAudio } from '@/lib/audio-manager';
import { useAudioPlayer } from 'expo-audio';
import { useEffect } from 'react';
import { AppState } from 'react-native';

const TOUCH_SOUND_SOURCE = require('../assets/audio/sfx/touch.mp3');

export function AudioProvider() {
  const touchSoundPlayer = useAudioPlayer(TOUCH_SOUND_SOURCE, {
    downloadFirst: true,
    keepAudioSessionActive: true,
    updateInterval: 50,
  });
  useEffect(() => registerTouchSoundPlayer(touchSoundPlayer), [touchSoundPlayer]);

  useEffect(() => {
    touchSoundPlayer.loop = false;
  }, [touchSoundPlayer]);

  useEffect(() => {
    initializeAudio();
    const subscription = AppState.addEventListener('change', (state) => {
      setAudioAppActive(state === 'active');
    });
    return () => {
      subscription.remove();
      shutdownAudio();
    };
  }, []);

  return null;
}
