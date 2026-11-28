import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { ThemedText } from './themed-text';
import { CelebrationConfetti } from './celebration-confetti';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { TRAINER_CLASS_PRESENTATION } from '@/lib/trainer-class-presentation';
import { playSoundEffect, SFX } from '@/lib/audio-manager';

export function ClassCompletionCelebration({ trainerClass, busy, onContinue }) {
  const theme = TRAINER_CLASS_PRESENTATION[trainerClass];
  const reduced = useReducedMotion();
  const sounded = useRef(false);
  useEffect(() => {
    if (sounded.current) return;
    sounded.current = true;
    playSoundEffect(SFX.GRADUATION);
  }, []);
  const shared = trainerClass === 'all';
  return <View style={styles.content}>
    <View style={styles.badgeArea}>
      <View style={[styles.badge, { borderColor: theme.accent, backgroundColor: theme.tint }]}>
        <MaterialCommunityIcons name="trophy-outline" size={54} color={theme.accent} />
        <View style={styles.check}><MaterialIcons name="check" size={22} color="#FFFFFF" /></View>
      </View>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <CelebrationConfetti colors={[theme.accent, '#E7C66C']} reduceMotion={reduced !== false} />
      </View>
    </View>
    <ThemedText style={styles.eyebrow}>COLLECTION MILESTONE</ThemedText>
    <ThemedText accessibilityRole="header" style={styles.title}>{shared ? 'All Three Classes Complete!' : `${theme.name} Class Complete!`}</ThemedText>
    <ThemedText style={styles.description}>{shared
      ? "You've discovered every regular breed across Companion, Sleuth, and Adventurer. An incredible achievement worthy of a true DoggyDex champion!"
      : `You’ve discovered every regular breed in the ${theme.name} class. A collection worth celebrating!`}</ThemedText>
    {shared ? <View style={styles.completionSummary}>
      {[
        { key: 'companion', symbol: '\u2764\uFE0F' },
        { key: 'sleuth', symbol: '\uD83D\uDD0E' },
        { key: 'adventurer', symbol: '\uD83E\uDDED' },
      ].map(({ key, symbol }) => <View key={key} accessible accessibilityLabel={`${TRAINER_CLASS_PRESENTATION[key].name} Complete`} style={styles.completedClass}>
        <ThemedText style={styles.classSymbol}>{symbol}</ThemedText>
        <ThemedText style={styles.classLabel}>{TRAINER_CLASS_PRESENTATION[key].name} Complete</ThemedText>
        <MaterialIcons name="check" size={18} color="#518259" />
      </View>)}
    </View> : <View style={styles.legendaryHint}>
      <View accessible accessibilityLabel="Undiscovered legendary dog silhouette" style={styles.silhouette}>
        <MaterialCommunityIcons name="dog-side" size={44} color="#514737" />
        <View style={styles.question}><ThemedText style={styles.questionText}>?</ThemedText></View>
      </View>
      <View style={styles.hintCopy}>
        <ThemedText style={styles.hintTitle}>A legendary breed awaits!</ThemedText>
        <ThemedText style={styles.hintBody}>A mysterious legendary breed can now appear in your quiz. Identify it correctly to add it to your DoggyDex!</ThemedText>
      </View>
    </View>}
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={onContinue}
      style={({ pressed }) => [styles.button, (busy || pressed) && { opacity: .7 }]}>
      <ThemedText style={styles.buttonText}>{busy ? 'Saving…' : 'Keep Exploring'}</ThemedText>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', gap: 14, paddingVertical: 6 },
  badgeArea: { width: 136, height: 120, alignItems: 'center', justifyContent: 'center' },
  badge: { width: 102, height: 102, borderRadius: 51, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', right: -3, bottom: 0, borderRadius: 18, padding: 5, backgroundColor: '#518259', borderWidth: 3, borderColor: '#FFF9EF' },
  eyebrow: { fontSize: 11, lineHeight: 16, letterSpacing: 2, fontWeight: '800', color: '#94702F', textAlign: 'center' },
  title: { fontSize: 27, lineHeight: 33, fontWeight: '900', color: '#35291F', textAlign: 'center' },
  description: { fontSize: 16, lineHeight: 24, color: '#6B5747', textAlign: 'center' },
  completionSummary: { width: '100%', paddingHorizontal: 14, paddingVertical: 10, gap: 7, borderRadius: 18, borderWidth: 1, borderColor: '#E8D6A8', backgroundColor: '#FFFBF0', marginVertical: 4 },
  completedClass: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  classSymbol: { width: 24, fontSize: 18, lineHeight: 24, textAlign: 'center' },
  classLabel: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#755324' },
  legendaryHint: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: '#E8D6A8', backgroundColor: '#FFF3D9', marginVertical: 4 },
  silhouette: { width: 52, height: 60, alignItems: 'center', justifyContent: 'center' },
  question: { position: 'absolute', right: -2, bottom: 0, width: 22, height: 22, borderRadius: 11, backgroundColor: '#E7C66C', alignItems: 'center', justifyContent: 'center' },
  questionText: { fontSize: 15, lineHeight: 20, fontWeight: '900', color: '#514737' },
  hintCopy: { flex: 1, minWidth: 0, gap: 4 },
  hintTitle: { fontSize: 14, lineHeight: 20, fontWeight: '800', color: '#755324' },
  hintBody: { fontSize: 13, lineHeight: 19, color: '#6B5747' },
  button: { width: '100%', minHeight: 52, padding: 14, justifyContent: 'center', borderRadius: 16, backgroundColor: '#FF6A00' },
  buttonText: { color: '#FFFFFF', fontSize: 17, lineHeight: 24, fontWeight: '800', textAlign: 'center' },
});
