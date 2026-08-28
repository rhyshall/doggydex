import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { auth } from '@/lib/firebase-services';
import {
  getAudioPreferences,
  initializeAudio,
  playTouchSound,
  setGameMusicEnabled,
  setHapticsEnabled,
  setSoundEffectsEnabled,
  setTouchSoundsEnabled,
  subscribeToAudioPreferences,
} from '@/lib/audio-manager';
import { MaterialIcons } from '@expo/vector-icons';
import { useAssets } from 'expo-asset';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function SettingRow({ description, icon, label, onChange, value }) {
  return (
    <View style={styles.settingRow}>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: value }}
        accessibilityLabel={label}
        onPress={() => onChange(!value)}
        style={({ pressed }) => [styles.settingRowButton, pressed && styles.settingRowPressed]}
      >
        <View style={styles.settingIcon}>
          <MaterialIcons name={icon} size={21} color="#C88727" />
        </View>
        <View style={styles.settingCopy}>
          <ThemedText style={styles.settingTitle}>{label}</ThemedText>
          <ThemedText style={styles.settingDescription}>{description}</ThemedText>
        </View>
      </Pressable>
      <ThemedText style={[styles.settingStatus, value && styles.settingStatusEnabled]}>
        {value ? 'ON' : 'OFF'}
      </ThemedText>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: '#D8CDBF', true: '#F7B56F' }}
        thumbColor={value ? DoggyDexTheme.colors.primary : '#F7F2EB'}
      />
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [audioPreferences, setAudioPreferences] = useState(getAudioPreferences());
  const [audioTestAssets, audioTestAssetError] = useAssets([
    require('../assets/audio/sfx/correct.mp3'),
  ]);
  const audioTestUri = audioTestAssets?.[0]?.localUri || audioTestAssets?.[0]?.uri || null;
  const audioTestPlayer = useAudioPlayer(null, {
    downloadFirst: false,
    keepAudioSessionActive: true,
    updateInterval: 100,
  });
  const audioTestStatus = useAudioPlayerStatus(audioTestPlayer);

  useEffect(() => {
    audioTestPlayer.volume = 1;
    audioTestPlayer.loop = false;
  }, [audioTestPlayer]);

  useEffect(() => {
    if (audioTestUri) audioTestPlayer.replace({ uri: audioTestUri });
  }, [audioTestPlayer, audioTestUri]);

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) router.replace('/doggydex');
  }), [router]);

  useEffect(() => {
    initializeAudio().then(setAudioPreferences);
    return subscribeToAudioPreferences(setAudioPreferences);
  }, []);

  const updatePreferenceOnScreen = (key, enabled) => {
    setAudioPreferences((current) => ({ ...current, [key]: enabled }));
  };

  const changeWithTouch = (key, setter) => async (enabled) => {
    updatePreferenceOnScreen(key, enabled);
    await playTouchSound();
    try {
      await setter(enabled);
    } catch (error) {
      setAudioPreferences(getAudioPreferences());
      console.warn(`Failed to update ${key}`, error);
    }
  };

  const changeTouchSounds = async (enabled) => {
    updatePreferenceOnScreen('touchSoundsEnabled', enabled);
    if (!enabled) await playTouchSound();
    try {
      await setTouchSoundsEnabled(enabled);
      if (enabled) await playTouchSound();
    } catch (error) {
      setAudioPreferences(getAudioPreferences());
      console.warn('Failed to update touchSoundsEnabled', error);
    }
  };

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top + 14, 28),
            paddingBottom: Math.max(insets.bottom + 24, 32),
          },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Back to home"
            accessibilityRole="button"
            onPress={() => {
              playTouchSound();
              router.back();
            }}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <MaterialIcons name="arrow-back" size={24} color={DoggyDexTheme.colors.text} />
          </Pressable>
          <ThemedText style={styles.title}>Settings</ThemedText>
          <View style={styles.headerSpacer} />
        </View>

        <View>
          <ThemedText style={styles.sectionLabel}>AUDIO &amp; FEEDBACK</ThemedText>
          <View style={styles.card}>
            <SettingRow
              description="Background music"
              icon="music-note"
              label="Music"
              value={audioPreferences.gameMusicEnabled}
              onChange={changeWithTouch('gameMusicEnabled', setGameMusicEnabled)}
            />
            <View style={styles.divider} />
            <SettingRow
              description="Answers, achievements & celebrations"
              icon="volume-up"
              label="Sound Effects"
              value={audioPreferences.soundEffectsEnabled}
              onChange={changeWithTouch('soundEffectsEnabled', setSoundEffectsEnabled)}
            />
            <View style={styles.divider} />
            <SettingRow
              description="Buttons & menu interactions"
              icon="touch-app"
              label="Touch Sounds"
              value={audioPreferences.touchSoundsEnabled}
              onChange={changeTouchSounds}
            />
            <View style={styles.divider} />
            <SettingRow
              description="Vibration feedback"
              icon="vibration"
              label="Haptics"
              value={audioPreferences.hapticsEnabled}
              onChange={changeWithTouch('hapticsEnabled', setHapticsEnabled)}
            />
          </View>
        </View>

        {__DEV__ ? (
          <View style={styles.audioTestCard}>
            <ThemedText style={styles.audioTestTitle}>Audio self-test</ThemedText>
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
              onPress={() => {
                try {
                  if (audioTestStatus.playing) void audioTestPlayer.seekTo(0);
                  audioTestPlayer.setPlaybackRate(0.65);
                  audioTestPlayer.play();
                } catch (error) {
                  console.warn('[AUDIO] Self-test playback failed', error);
                }
              }}
              style={({ pressed }) => [styles.audioTestButton, pressed && styles.pressed]}
            >
              <ThemedText style={styles.audioTestButtonText}>Play test sound</ThemedText>
            </Pressable>
          </View>
        ) : null}

      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,246,232,0.96)',
    ...DoggyDexTheme.shadow,
  },
  title: { flex: 1, color: '#FFFFFF', fontSize: 28, lineHeight: 34, fontWeight: '900', textAlign: 'center' },
  headerSpacer: { width: 44 },
  sectionLabel: { color: '#6C5745', fontSize: 12, lineHeight: 17, fontWeight: '900', letterSpacing: 1.1, marginLeft: 6, marginBottom: 9 },
  card: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: DoggyDexTheme.radii.large, backgroundColor: 'rgba(255,246,232,0.96)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)', ...DoggyDexTheme.shadow },
  settingRow: { minHeight: 78, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 4 },
  settingRowButton: { flex: 1, minHeight: 78, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 4, paddingVertical: 12 },
  settingRowPressed: { backgroundColor: 'rgba(247,181,111,0.13)' },
  settingIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0D4' },
  settingCopy: { flex: 1, minWidth: 0 },
  settingTitle: { color: DoggyDexTheme.colors.text, fontSize: 15, lineHeight: 20, fontWeight: '900' },
  settingDescription: { color: DoggyDexTheme.colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 2 },
  settingStatus: { width: 28, color: DoggyDexTheme.colors.textSecondary, fontSize: 10, lineHeight: 14, fontWeight: '900', textAlign: 'right' },
  settingStatusEnabled: { color: DoggyDexTheme.colors.primary },
  divider: { height: 1, backgroundColor: '#E6D8C8', marginLeft: 56, marginRight: 4 },
  audioTestCard: { gap: 7, padding: 16, borderRadius: 16, backgroundColor: 'rgba(255,246,232,0.96)', ...DoggyDexTheme.shadow },
  audioTestTitle: { color: DoggyDexTheme.colors.text, fontSize: 15, lineHeight: 20, fontWeight: '900' },
  audioTestStatus: { color: DoggyDexTheme.colors.textSecondary, fontSize: 11, lineHeight: 16 },
  audioTestButton: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: DoggyDexTheme.colors.primary },
  audioTestButtonText: { color: '#FFFFFF', fontSize: 13, lineHeight: 17, fontWeight: '900' },
  pressed: { opacity: 0.72 },
});
