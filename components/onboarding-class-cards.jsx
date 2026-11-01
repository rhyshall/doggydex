import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { breedTier } from '@/lib/trainer-path-rules';
import { classCardIds, classCardRarity } from '@/lib/onboarding-class-cards';
import { TrainerCardGrid } from './trainer-card-grid';
import { ThemedText } from './themed-text';
import { DiscoveryCompletion } from './discovery-completion';

export function OnboardingClassCards({ ids, catalog, selectedIds, revealId, target, path, busy, error, onChoose, onContinue }) {
  const visibleIds = classCardIds(ids, selectedIds);
  const [flippedId, setFlippedId] = useState(null);
  const continueRef = useRef(onContinue);
  continueRef.current = onContinue;
  const completed = selectedIds.filter(id => ids.includes(id)).length >= target;
  const revealed = Boolean(revealId && flippedId === revealId);
  const rarity = classCardRarity(breedTier(path, revealId));
  useEffect(() => {
    if (!revealId) setFlippedId(null);
  }, [revealId]);
  useEffect(() => {
    if (!revealed || busy || error || completed) return;
    const timer = setTimeout(() => continueRef.current(), rarity ? 2400 : 1200);
    return () => clearTimeout(timer);
  }, [revealed, revealId, busy, error, completed, rarity]);
  return <View style={styles.container}>
    <TrainerCardGrid onboardingGrid ids={visibleIds} catalog={catalog} selectedIds={selectedIds}
      accent="#D69A45" disabled={busy || Boolean(revealId)} revealId={revealId}
      onChoose={slot => onChoose(ids.indexOf(visibleIds[slot]))}
      onRevealComplete={id => { if (id === revealId) setFlippedId(id); }} />
    {!completed ? <View style={styles.reward} accessibilityLiveRegion="polite">
      {revealed ? <>
        <MaterialIcons name="auto-awesome" size={20} color="#D69A45" />
        <ThemedText style={styles.rewardText}>{rarity ? `${rarity} ${catalog[revealId].name}` : catalog[revealId].name}</ThemedText>
      </> : null}
    </View> : null}
    {revealed && completed ? <DiscoveryCompletion busy={busy} onContinue={onContinue} /> : error && revealId ? <Pressable accessibilityRole="button" disabled={busy} onPress={onContinue} style={styles.retry}><ThemedText style={styles.retryText}>Retry Continue</ThemedText></Pressable> : null}
  </View>;
}
const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  reward: { minHeight: 32, paddingVertical: 6, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  rewardText: { flexShrink: 1, color: '#925B17', fontSize: 14, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  retry: { backgroundColor: '#FF6A00', padding: 12, borderRadius: 14, alignItems: 'center' },
  retryText: { color: '#FFFFFF', fontWeight: '700' },
});
