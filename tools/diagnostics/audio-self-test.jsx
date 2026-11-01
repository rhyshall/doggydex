// Manual diagnostic only. Not imported by any app route.
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useAssets } from 'expo-asset';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { ThemedText } from '../../components/themed-text';
import { DoggyDexTheme } from '../../constants/theme';

export default function AudioSelfTest() {
  const [testError, setTestError] = useState('');
  const [liveTestStatus, setLiveTestStatus] = useState(null);
  const [audioTestAssets, audioTestAssetError] = useAssets([
    require('../../assets/audio/sfx/correct.mp3'),
  ]);
  const testAsset = audioTestAssets?.[0];
  const audioTestUri = testAsset?.localUri || testAsset?.uri || null;
  const audioTestPlayer = useAudioPlayer(audioTestUri ? { uri: audioTestUri } : null, {
    downloadFirst: false,
    keepAudioSessionActive: true,
    updateInterval: 100,
  });
  const eventTestStatus = useAudioPlayerStatus(audioTestPlayer);
  const audioTestStatus = liveTestStatus || eventTestStatus;

  useEffect(() => {
    setLiveTestStatus(null);
    setTestError('');
    // Read native state directly: an idle player's initial event can precede
    // the hook subscription, leaving the diagnostic text stale.
    const poll = setInterval(() => {
      try { setLiveTestStatus(audioTestPlayer.currentStatus); }
      catch (error) { setTestError(error.message || String(error)); }
    }, 250);
    return () => clearInterval(poll);
  }, [audioTestPlayer]);

  useEffect(() => {
    audioTestPlayer.volume = 1;
    audioTestPlayer.loop = false;
  }, [audioTestPlayer]);


  return <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 64 }}>
          <View style={styles.audioTestCard}>
            <ThemedText style={styles.audioTestTitle}>Audio self-test</ThemedText>
            <ThemedText style={styles.audioTestStatus}>{`Format: MP3 | Time: ${Number(audioTestStatus.currentTime || 0).toFixed(2)} / ${Number(audioTestStatus.duration || 0).toFixed(2)}s`}</ThemedText>
            {testError ? <ThemedText selectable style={styles.audioTestStatus}>{testError}</ThemedText> : null}
            <ThemedText style={styles.audioTestStatus}>
              {`Loaded: ${audioTestStatus.isLoaded ? 'yes' : 'no'}  •  Playing: ${audioTestStatus.playing ? 'yes' : 'no'}  •  Muted: ${audioTestStatus.mute ? 'yes' : 'no'}`}
            </ThemedText>
            <ThemedText style={styles.audioTestStatus}>
              {`State: ${audioTestStatus.playbackState || 'unknown'}  •  Waiting: ${audioTestStatus.reasonForWaitingToPlay || 'no'}`}
            </ThemedText>
            <ThemedText style={styles.audioTestStatus} numberOfLines={3}>
              {audioTestAssetError
                ? `Asset error: ${audioTestAssetError.message || String(audioTestAssetError)}`
                : `Asset URI: ${audioTestUri || 'not resolved'}`}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                try {
                  setTestError('');
                  if (!audioTestPlayer.isLoaded) {
                    setTestError('The native player has not loaded this file. Try the other format below.');
                    return;
                  }
                  if (Platform.OS === 'web') void audioTestPlayer.seekTo(0);
                  else await audioTestPlayer.seekTo(0);
                  audioTestPlayer.setPlaybackRate(1);
                  audioTestPlayer.play();
                } catch (error) {
                  setTestError(error.message || String(error));
                  console.warn('[AUDIO] Self-test playback failed', error);
                }
              }}
              style={({ pressed }) => [styles.audioTestButton, pressed && styles.pressed]}
            >
              <ThemedText style={styles.audioTestButtonText}>Play test sound</ThemedText>
            </Pressable>
          </View>
</ScrollView>;
}
const styles = StyleSheet.create({
  audioTestCard: { gap: 7, padding: 16, borderRadius: 16, backgroundColor: 'rgba(255,246,232,0.96)', ...DoggyDexTheme.shadow },
  audioTestTitle: { color: DoggyDexTheme.colors.text, fontSize: 15, lineHeight: 20, fontWeight: '900' },
  audioTestStatus: { color: DoggyDexTheme.colors.textSecondary, fontSize: 11, lineHeight: 16 },
  audioTestButton: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: DoggyDexTheme.colors.primary },
  audioTestButtonText: { color: '#FFFFFF', fontSize: 13, lineHeight: 17, fontWeight: '900' },
  pressed: { opacity: 0.85 },
});
