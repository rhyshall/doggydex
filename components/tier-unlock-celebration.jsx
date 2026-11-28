import { LeaderboardUnlockCelebration } from './leaderboard-unlock-celebration';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DoggyDexTheme } from '@/constants/theme';
import { playSoundEffect, playTouchSound, triggerHaptic, SFX, HAPTIC } from '@/lib/audio-manager';
import { BreedSilhouette } from './breed-silhouette';
import { CelebrationConfetti } from './celebration-confetti';
import { QuizCoachmarkBackdrop } from './quiz-coachmark-backdrop';
import { ThemedText } from './themed-text';

const COLORS = [DoggyDexTheme.colors.primary, DoggyDexTheme.colors.gold, '#FFE7AC'];

export function TierUnlockCelebration({ tier, onContinue, reduceMotion = false }) {
  return <>
    <QuizCoachmarkBackdrop visible={Boolean(tier)} reduceMotion={reduceMotion} />
    <Modal visible={Boolean(tier)} transparent animationType="none" statusBarTranslucent onRequestClose={() => {}}>
      {tier?.exploration ? <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}><ScrollView style={{ flexGrow: 0 }} contentContainerStyle={styles.card}><LeaderboardUnlockCelebration exploration onContinue={onContinue} /></ScrollView></View> : tier ? <TierUnlockContent key={tier.unlockLevel} tier={tier} onContinue={onContinue} reduceMotion={reduceMotion} /> : null}
    </Modal>
  </>;
}

function TierUnlockContent({ tier, onContinue, reduceMotion }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [ready, setReady] = useState(false);
  const buttonFade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(buttonFade, { toValue: 1, duration: 2000, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [buttonFade]);
  const [burst, setBurst] = useState(false);
  const continued = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;
  const cards = useRef(Array.from({ length: 4 }, () => new Animated.Value(0))).current;
  const mysteryBreeds = tier.breedIds.slice(0, width < 360 ? 3 : 4);

  useEffect(() => {
    // These shared utilities honor Sound Effects/Haptics and app-active settings.
    playSoundEffect(SFX.TIER_UNLOCK);
    triggerHaptic(HAPTIC.RANK_UNLOCK);
    const entrance = Animated.sequence([
      Animated.delay(reduceMotion ? 0 : 120),
      Animated.timing(progress, { toValue: 1, duration: reduceMotion ? 0 : 430, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true }),
      Animated.stagger(reduceMotion ? 0 : 100, cards.map((value) => Animated.timing(value, {
        toValue: 1, duration: reduceMotion ? 0 : 240, easing: Easing.out(Easing.cubic), useNativeDriver: true,
      }))),
    ]);
    entrance.start();
    const burstTimer = setTimeout(() => setBurst(true), reduceMotion ? 0 : 380);
    const readyTimer = setTimeout(() => setReady(true), 2000);
    return () => { entrance.stop(); clearTimeout(burstTimer); clearTimeout(readyTimer); };
  }, [cards, progress, reduceMotion]);

  return <View style={styles.overlay} accessibilityViewIsModal>
    <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]} bounces={false}>
      <Animated.View style={[styles.card, { opacity: progress, transform: [{ scale: reduceMotion ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }) }] }]}>
        <ThemedText style={styles.level}>LEVEL {tier.level} REACHED</ThemedText>
        <View style={styles.badge}><MaterialIcons name="lock-open" size={42} color={DoggyDexTheme.colors.primary} /></View>
        <ThemedText accessibilityRole="header" style={styles.title}>TIER {tier.tierNumber} UNLOCKED!</ThemedText>
        <ThemedText style={styles.message}>{tier.total} new {tier.total === 1 ? 'breed' : 'breeds'} added to your quiz!</ThemedText>
        <ThemedText style={styles.subtitle}>Can you discover them all?</ThemedText>
        <View style={styles.mysteries}>
          {mysteryBreeds.map((id, index) => <Animated.View key={id} accessible accessibilityLabel="Mystery breed" style={[styles.mystery, {
            opacity: cards[index], transform: [{ translateY: reduceMotion ? 0 : cards[index].interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
          }]}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <BreedSilhouette name={id.replace(/_/g, ' ')} color="#53483E" />
            </View>
            <ThemedText style={styles.question}>???</ThemedText>
          </Animated.View>)}
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => {
          if (!ready || continued.current) return;
          continued.current = true;
          playTouchSound();
          onContinue();
        }} style={({ pressed }) => [styles.button, { backgroundColor: '#9A9690' }, pressed && { transform: [{ scale: 0.98 }] }]}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { borderRadius: 16, backgroundColor: DoggyDexTheme.colors.primary, opacity: buttonFade }]} />
          <ThemedText style={styles.buttonText}>Continue</ThemedText>
        </Pressable>
      </Animated.View>
    </ScrollView>
    {burst ? <CelebrationConfetti colors={COLORS} paws reduceMotion={reduceMotion} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  card: { width: '100%', maxWidth: 410, alignItems: 'center', padding: 22, borderRadius: DoggyDexTheme.radii.large, backgroundColor: DoggyDexTheme.colors.card, borderWidth: 2, borderColor: DoggyDexTheme.colors.gold, ...DoggyDexTheme.shadow },
  level: { color: DoggyDexTheme.colors.textSecondary, fontSize: 12, lineHeight: 18, letterSpacing: 1, fontWeight: '800', textAlign: 'center' },
  badge: { width: 90, height: 90, borderRadius: 26, backgroundColor: '#FFE4B5', borderWidth: 2, borderColor: DoggyDexTheme.colors.gold, alignItems: 'center', justifyContent: 'center', marginVertical: 16 },
  title: { color: DoggyDexTheme.colors.text, fontSize: 25, lineHeight: 30, fontWeight: '900', textAlign: 'center' },
  message: { color: DoggyDexTheme.colors.text, fontSize: 18, lineHeight: 24, fontWeight: '800', textAlign: 'center', marginTop: 14 },
  subtitle: { color: DoggyDexTheme.colors.textSecondary, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 6 },
  mysteries: { flexDirection: 'row', width: '100%', gap: 6, marginVertical: 22 },
  mystery: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 8, borderRadius: 12, backgroundColor: '#E9DFD1', borderWidth: 1, borderColor: DoggyDexTheme.colors.border },
  question: { color: DoggyDexTheme.colors.textSecondary, fontSize: 14, lineHeight: 20, fontWeight: '900' },
  button: { width: '100%', minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: DoggyDexTheme.radii.medium, backgroundColor: DoggyDexTheme.colors.primary, borderWidth: 2, borderColor: DoggyDexTheme.colors.gold },
  buttonWaiting: { opacity: 0.45 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '900' },
});
