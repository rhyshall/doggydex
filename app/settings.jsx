import { TrainerPathUpgrade } from '@/components/trainer-path-upgrade';
import { AdPrivacyOptions } from '@/components/ad-privacy-options';
import { TeenAdvertisingOptions } from '@/components/teen-advertising-options';
import { useBreedPhonetics, useDoggyDexPhonetics, useConfirmBeforeQuitting } from '@/hooks/use-breed-phonetics';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import {
  getAudioPreferences,
  initializeAudio,
  playTouchSound,
  setLobbyMusicEnabled,
  setHapticsEnabled,
  setSoundEffectsEnabled,
  setTouchSoundsEnabled,
  subscribeToAudioPreferences,
} from '@/lib/audio-manager';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function SettingRow({ description, icon, label, onChange, value, rowStyle }) {
  return (
    <View style={[styles.settingRow, rowStyle]}>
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
  const [showPhonetics, setShowPhonetics] = useBreedPhonetics();
  const [showDexPhonetics, setShowDexPhonetics] = useDoggyDexPhonetics();
  const [confirmBeforeQuitting, setConfirmBeforeQuitting] = useConfirmBeforeQuitting();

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
          <TrainerPathUpgrade />
          <ThemedText style={styles.sectionLabel}>AUDIO &amp; FEEDBACK</ThemedText>
          <View style={styles.card}>
            <SettingRow
              description="Music during onboarding, home & menus"
              icon="music-note"
              label="Menu Music"
              value={audioPreferences.lobbyMusicEnabled}
              onChange={changeWithTouch('lobbyMusicEnabled', setLobbyMusicEnabled)}
            />
            <View style={styles.divider} />
            <SettingRow
              description="Quiz feedback, discoveries & rewards"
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

        <View style={styles.followingSection}>
          <ThemedText style={styles.sectionLabel}>GAMEPLAY</ThemedText>
          <View style={[styles.card, styles.gameplayCard]}>
            <SettingRow icon="exit-to-app" label="Confirm Before Quitting"
              description="Ask before leaving an active quiz."
              value={confirmBeforeQuitting} onChange={enabled => {
                void playTouchSound();
                void setConfirmBeforeQuitting(enabled).catch(() => Alert.alert('Could not save preference', 'Please try again.'));
              }} />
          </View>
        </View>

        <View style={styles.followingSection}>
          <ThemedText style={styles.sectionLabel}>DISPLAY</ThemedText>
          <View style={styles.card}>
            <SettingRow icon="record-voice-over" label="Quiz Pronunciations" rowStyle={styles.pronunciationRow}
              description="Show phonetic breed names during quizzes."
              value={showPhonetics} onChange={enabled => {
                void playTouchSound();
                void setShowPhonetics(enabled).catch(() => Alert.alert('Could not save preference', 'Please try again.'));
              }} />
            <View style={styles.divider} />
            <SettingRow icon="record-voice-over" label="DoggyDex Pronunciations" rowStyle={styles.pronunciationRow}
              description="Show phonetic breed names in your collection."
              value={showDexPhonetics} onChange={enabled => {
                void playTouchSound();
                void setShowDexPhonetics(enabled).catch(() => Alert.alert('Could not save preference', 'Please try again.'));
              }} />
          </View>
        </View>
        <AdPrivacyOptions />
        <TeenAdvertisingOptions />
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 16, gap: 18 },
  followingSection: { marginTop: 10 },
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
  title: { flex: 1, minWidth: 0, color: '#FFFFFF', fontSize: 33, lineHeight: 40, fontWeight: '800', textAlign: 'center', textShadowColor: 'rgba(65,39,23,0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  headerSpacer: { width: 44 },
  sectionLabel: { color: '#503323', fontSize: 15, lineHeight: 21, fontWeight: '800', letterSpacing: 1.3, marginLeft: 6, marginBottom: 13 },
  card: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: DoggyDexTheme.radii.large, backgroundColor: 'rgba(255,246,232,0.96)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)', ...DoggyDexTheme.shadow },
  gameplayCard: { paddingVertical: 10 },
  pronunciationRow: { paddingVertical: 5 },
  settingRow: { minHeight: 78, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 4 },
  settingRowButton: { flex: 1, minWidth: 0, minHeight: 78, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 4, paddingVertical: 12 },
  settingRowPressed: { backgroundColor: 'rgba(247,181,111,0.13)' },
  settingIcon: { width: 40, height: 40, flexShrink: 0, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0D4' },
  settingCopy: { flex: 1, minWidth: 0 },
  settingTitle: { color: '#492D20', fontSize: 15, lineHeight: 21, fontWeight: '800' },
  settingDescription: { color: '#796653', fontSize: 12, lineHeight: 17, fontWeight: '400', marginTop: 2 },
  settingStatus: { width: 28, color: DoggyDexTheme.colors.textSecondary, fontSize: 10, lineHeight: 14, fontWeight: '900', textAlign: 'right' },
  settingStatusEnabled: { color: DoggyDexTheme.colors.primary },
  divider: { height: 1, backgroundColor: '#E6D8C8', marginLeft: 56, marginRight: 4 },
  pressed: { opacity: 0.72 },
});
