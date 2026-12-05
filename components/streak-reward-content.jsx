import { ThemedText } from '@/components/themed-text';
import { DoggyDexTheme } from '@/constants/theme';
import { quizStyles } from '@/styles/quizStyles';
import { getStreakBonusXP } from '@/lib/progression-rules';
import { StyleSheet, View } from 'react-native';

export function StreakBadge({ streak, width = 190, majorMilestone = false, caption = 'STREAK!', withShadow = true }) {
  return <View accessible accessibilityLabel={`${streak} correct answer streak${caption ? `, ${caption}` : ''}`} style={[styles.streakBacking, majorMilestone && styles.majorBacking, !withShadow && styles.noShadow]}>
    <View style={styles.streakNumberRow}>
      {getStreakBonusXP(streak) > 0 ? <ThemedText style={styles.flame}>🔥</ThemedText> : null}
      <ThemedText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={[styles.streak, { fontSize: Math.min(majorMilestone ? 44 : 38, (width - 60) / (String(streak).length * 0.72)) }]}>{streak}</ThemedText>
    </View>
    {caption ? <ThemedText maxFontSizeMultiplier={1.2} style={styles.streakCaption}>{caption}</ThemedText> : null}
  </View>;
}

// Shared by the live animated reward and the tutorial's unsaved preview.
export function StreakRewardContent({ streak, bonusXP = 0, width = 190 }) {
  return <>
    {getStreakBonusXP(streak) > 0 ? <StreakBadge streak={streak} width={width} majorMilestone={bonusXP > 0 && streak >= 10} /> : null}
    <PointAward bonusXP={bonusXP} />
  </>;
}

export function PointAward({ bonusXP = 0 }) {
  return <View style={[quizStyles.mobilePlusOneBubble, bonusXP > 0 && styles.bonusBubble]}>
    <ThemedText style={[quizStyles.mobilePlusOneText, bonusXP > 0 && styles.bonus]}>+{10 + bonusXP}</ThemedText>
  </View>;
}

const styles = StyleSheet.create({
  streakBacking: {
    // Enlarge the artwork uniformly without changing its measured layout box.
    // The 110% entrance peak still fits inside the reserved badge space.
    transform: [{ scale: 0.74 * 1.12 }],
    maxWidth: '100%',
    alignItems: 'center',
    minWidth: 110,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#FFE3A3',
    borderWidth: 2.5,
    borderColor: DoggyDexTheme.colors.primary,
    shadowColor: '#2F251F',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.24,
    shadowRadius: 4,
    elevation: 6,
  },
  streakNumberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, maxWidth: '100%' },
  flame: { fontSize: 25, lineHeight: 32 },
  streak: { flexShrink: 1, color: '#8A3500', lineHeight: 48, fontWeight: '900', fontVariant: ['tabular-nums'], textAlign: 'center', includeFontPadding: false },
  streakCaption: { color: '#71350D', fontSize: 13, lineHeight: 17, fontWeight: '900', letterSpacing: 1.2, textAlign: 'center' },
  majorBacking: { borderColor: DoggyDexTheme.colors.gold, shadowColor: DoggyDexTheme.colors.gold, shadowOpacity: 0.45, shadowRadius: 9 },
  // A native elevation shadow is drawn separately from the fading ancestor
  // and can leave a rectangular flash as that animated subtree detaches.
  noShadow: { elevation: 0, shadowOpacity: 0, shadowRadius: 0 },
  bonus: { color: '#FFFFFF' },
  bonusBubble: { backgroundColor: '#A83E00', borderColor: DoggyDexTheme.colors.gold },
});
