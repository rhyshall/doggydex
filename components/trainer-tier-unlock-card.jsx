import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { BreedSilhouette } from './breed-silhouette';
import { MaterialIcons } from '@expo/vector-icons';
import { ThemedText } from './themed-text';
import { DoggyDexTheme } from '@/constants/theme';
import { TRAINER_CLASS_PRESENTATION } from '@/lib/trainer-class-presentation';
import { playSoundEffect, triggerHaptic, SFX, HAPTIC } from '@/lib/audio-manager';

export function TrainerTierUnlockCard({ pending, trainerClass }) {
  const theme = TRAINER_CLASS_PRESENTATION[trainerClass];
  const { fontScale } = useWindowDimensions();
  const dogCount = pending.breedIds.length;
  const countBadgeSize = Math.max(28, String(dogCount).length * 10 + 12) * Math.max(1, fontScale);
  useEffect(() => {
    playSoundEffect(SFX.TIER_UNLOCK);
    triggerHaptic(HAPTIC.RANK_UNLOCK);
  }, []);
  return <View style={styles.content}>
    <View style={styles.badge}><MaterialIcons name="lock-open" size={32} color={DoggyDexTheme.colors.primary} /></View>
    <ThemedText style={[styles.eyebrow, { color: theme?.accent }]}>{theme?.name || 'TRAINER'} PATH</ThemedText>
    <ThemedText accessibilityRole="header" style={styles.title}>Tier {pending.tier} unlocked!</ThemedText>
    <View style={styles.discoveryHighlight} accessible accessibilityLabel={`${dogCount} dogs are now discoverable!`}>
      <View style={[styles.countBadge, { width: countBadgeSize, height: countBadgeSize, borderRadius: countBadgeSize / 2 }]}>
        <ThemedText style={styles.count}>{dogCount}</ThemedText>
      </View>
      <ThemedText style={styles.description}>dogs are now discoverable!</ThemedText>
    </View>
    <View style={styles.grid}>{pending.breedIds.map(id => {
      return <View key={id} style={styles.breed}>
        <View style={styles.photo} accessible accessibilityLabel="Undiscovered dog">
          <View style={{ width: '100%', height: '100%' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><BreedSilhouette name={id} width="100%" height="100%" color="#53483E" /></View>
        </View>
        <ThemedText style={styles.name}>???</ThemedText>
      </View>;
    })}</View>
  </View>;
}
const styles = StyleSheet.create({
  content: { alignItems: 'center', gap: 10 },
  badge: { padding: 12, borderRadius: 20, backgroundColor: '#FFE9C4', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 12, lineHeight: 18, fontWeight: '800', letterSpacing: 1 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '900', textAlign: 'center', color: DoggyDexTheme.colors.text },
  discoveryHighlight: { alignSelf: 'center', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: '#FFF0E2' },
  countBadge: { flexShrink: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: DoggyDexTheme.colors.primary },
  count: { fontSize: 16, lineHeight: 20, fontWeight: '800', color: '#FFFFFF', textAlign: 'center' },
  description: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#795337' },
  grid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 6 },
  breed: { flexBasis: '28%', flexGrow: 1, maxWidth: 130, borderRadius: 14, overflow: 'hidden', backgroundColor: DoggyDexTheme.colors.surface, borderWidth: 1, borderColor: DoggyDexTheme.colors.border },
  photo: { width: '100%', aspectRatio: 1.25, alignItems: 'center', justifyContent: 'center', padding: 4 },
  name: { padding: 8, fontSize: 13, lineHeight: 18, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
});
