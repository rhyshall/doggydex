import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DoggyDexTheme } from '@/constants/theme';
import { getLevelProgress, xpRequiredForLevel } from '@/lib/progression-store';
import { config } from '@/lib/trainer-path-rules';
import { FrostedGlassCard } from './frosted-glass-card';
import { ThemedText } from './themed-text';

const TARGET_LEVEL = config.unlockLevels[3];
const TARGET_XP = Array.from({ length: TARGET_LEVEL - 1 }, (_, index) => xpRequiredForLevel(index + 1)).reduce((sum, xp) => sum + xp, 0);

export function LeaderboardsLocked({ profile, loading = false, error = null, onRetry, onBack }) {
  const insets = useSafeAreaInsets();
  const hasXP = typeof profile?.totalXP === 'number' && Number.isFinite(profile.totalXP) && profile.totalXP >= 0;
  const level = hasXP ? getLevelProgress(profile.totalXP).level : null;
  const progressXP = hasXP ? Math.min(profile.totalXP, TARGET_XP) : 0;
  const tierComplete = profile?.trainerPathState?.processedTiers?.some(tier => tier >= 4) === true;
  return <ScrollView style={styles.screen} contentContainerStyle={[styles.page, {
    paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16,
    paddingLeft: insets.left + 16, paddingRight: insets.right + 16,
  }]}>
    <FrostedGlassCard style={styles.panel}>
      <View style={styles.content}>
        <View style={styles.emblem} accessible={false}>
          <MaterialIcons name="emoji-events" size={50} color={DoggyDexTheme.colors.gold} />
        </View>
        <View style={styles.heading}>
          <ThemedText accessibilityRole="header" style={styles.title}>Leaderboards Locked</ThemedText>
          <ThemedText style={styles.subtitle}>Keep training to earn your place among the best!</ThemedText>
        </View>
        <View style={styles.requirements}>
          <View style={styles.requirement}>
            <View style={styles.requirementIcon}>
              <MaterialIcons name={tierComplete ? 'check-circle' : 'military-tech'} size={26} color={tierComplete ? DoggyDexTheme.colors.success : '#B64B00'} />
            </View>
            <View style={styles.requirementCopy}>
              <ThemedText style={styles.eyebrow}>YOUR NEXT MILESTONE</ThemedText>
              <ThemedText style={styles.requirementText}>Unlock Tier 4 at Level {TARGET_LEVEL}.</ThemedText>
            </View>
          </View>
          {loading ? <View style={styles.statusRow} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={DoggyDexTheme.colors.primary} />
            <ThemedText style={styles.statusText}>Loading your progress…</ThemedText>
          </View> : error || !hasXP ? <View style={styles.progressBlock} accessibilityLiveRegion="polite">
            <ThemedText style={styles.statusText}>We couldn’t load your progress. Please try again.</ThemedText>
            {onRetry ? <Pressable accessibilityRole="button" onPress={onRetry} style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}>
              <MaterialIcons name="refresh" size={20} color="#B64B00" />
              <ThemedText style={styles.retryText}>Retry progress</ThemedText>
            </Pressable> : null}
          </View> : <View style={styles.progressBlock}>
            <View style={styles.progressLabels}>
              <ThemedText style={styles.currentLevel}>Level {level}</ThemedText>
              <ThemedText style={styles.progressText}>Goal: Level {TARGET_LEVEL}</ThemedText>
            </View>
            <View accessibilityRole="progressbar" accessibilityLabel={`Progress toward Level ${TARGET_LEVEL}`}
              accessibilityValue={{ min: 0, max: TARGET_XP, now: progressXP, text: `Level ${level}. ${Math.max(0, TARGET_XP - profile.totalXP)} XP to Level ${TARGET_LEVEL}` }} style={styles.track}>
              <View style={[styles.fill, { width: `${progressXP / TARGET_XP * 100}%` }]} />
            </View>
            <ThemedText style={styles.progressText}>{tierComplete ? 'Tier 4 unlocked. Your leaderboard access is updating.' : level >= TARGET_LEVEL ? 'Level goal reached! Return to DoggyDex to continue your Tier 4 unlock.' : `${(TARGET_XP - profile.totalXP).toLocaleString()} XP to go — keep training!`}</ThemedText>
          </View>}
        </View>
        <Pressable accessibilityRole="button" onPress={onBack} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <MaterialIcons name="arrow-back" size={20} color="#FFFFFF" />
          <ThemedText style={styles.buttonText}>Back to DoggyDex</ThemedText>
        </Pressable>
      </View>
    </FrostedGlassCard>
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  page: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  panel: { width: '100%', maxWidth: 420, padding: 20, backgroundColor: 'rgba(255,246,232,0.88)', borderWidth: 1, borderColor: DoggyDexTheme.colors.border },
  content: { gap: 16, alignItems: 'center' },
  emblem: { width: 76, height: 76, borderRadius: 24, backgroundColor: '#FFF0DB', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: DoggyDexTheme.colors.border },
  heading: { gap: 6, alignItems: 'center' },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
  subtitle: { fontSize: 15, lineHeight: 22, textAlign: 'center', color: DoggyDexTheme.colors.textSecondary },
  requirements: { width: '100%', gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#FFF0DB', borderWidth: 1, borderColor: DoggyDexTheme.colors.border },
  requirement: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  requirementIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFE2B8', alignItems: 'center', justifyContent: 'center' },
  requirementCopy: { flex: 1, minWidth: 0, gap: 2 },
  eyebrow: { fontSize: 10, lineHeight: 15, letterSpacing: 0.8, fontWeight: '700', color: DoggyDexTheme.colors.textSecondary },
  requirementText: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: DoggyDexTheme.colors.text },
  progressBlock: { gap: 8 },
  progressLabels: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  currentLevel: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: DoggyDexTheme.colors.text },
  progressText: { fontSize: 13, lineHeight: 19, color: DoggyDexTheme.colors.textSecondary },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusText: { flexShrink: 1, fontSize: 13, lineHeight: 20, color: DoggyDexTheme.colors.textSecondary },
  retryButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 4 },
  retryText: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: '#B64B00' },
  track: { height: 9, borderRadius: 5, overflow: 'hidden', backgroundColor: DoggyDexTheme.colors.border },
  fill: { height: '100%', borderRadius: 5, backgroundColor: DoggyDexTheme.colors.primary },
  button: { width: '100%', minHeight: 52, padding: 12, borderRadius: DoggyDexTheme.radii.small, backgroundColor: DoggyDexTheme.colors.primary, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  buttonText: { flexShrink: 1, color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '800', textAlign: 'center' },
  pressed: { opacity: .85 },
});
