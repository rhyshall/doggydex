import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { getAudioPreferences, initializeAudio, setLobbyMusicEnabled, setQuizMusicEnabled, subscribeToAudioPreferences } from '@/lib/audio-manager';
import { quizStyles } from '@/styles/quizStyles';

export function MusicToggle({ category, style }) {
  const [preferences, setPreferences] = useState(getAudioPreferences);
  const key = category === 'quiz' ? 'quizMusicEnabled' : 'lobbyMusicEnabled';
  const enabled = preferences[key];
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToAudioPreferences(setPreferences);
    initializeAudio().then(() => { if (active) setPreferences(getAudioPreferences()); });
    return () => { active = false; unsubscribe(); };
  }, []);
  return <Pressable
    accessibilityRole="switch"
    accessibilityLabel={`${enabled ? 'Mute' : 'Unmute'} ${category} music`}
    accessibilityState={{ checked: enabled }}
    onPress={() => {
      const setter = category === 'quiz' ? setQuizMusicEnabled : setLobbyMusicEnabled;
      // Read the current shared value so rapid taps cannot use a stale render.
      void setter(!getAudioPreferences()[key]).catch(error => console.warn('Could not save music preference', error));
    }}
    style={({ pressed }) => [quizStyles.mobileTopBackButton, style, pressed && quizStyles.mobileTopBackButtonPressed]}
  >
    <MaterialIcons name={enabled ? 'music-note' : 'music-off'} size={24} color="#8A6A54" />
  </Pressable>;
}
