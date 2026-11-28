import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DoggyDexHeader } from './doggydex-header';
import { ThemedText } from './themed-text';
import { EndgameBreedCards, EndgameConfetti } from './endgame-decoration';
import { DoggyDexTheme } from '@/constants/theme';
import { HAPTIC, SFX, playSoundEffect, triggerHaptic } from '@/lib/audio-manager';

// A warm collection finale. This intentionally has its own choreography and
// composition, separate from the mastery cinematic.
export function DoggyDexCompleteCelebration({ milestone, onView, onContinueQuiz, reduceMotion }) {
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(0)).current;
  const stamp = useRef(new Animated.Value(0)).current;
  const [ready, setReady] = useState(false);
  const [confetti, setConfetti] = useState(false);
  const continued = useRef(false);
  const feedbackPlayed = useRef(false);
  useEffect(() => {
    const animation = Animated.sequence([
      Animated.timing(fade, { toValue: 1, duration: reduceMotion ? 0 : 480, useNativeDriver: true }),
      Animated.spring(stamp, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }),
    ]);
    if (reduceMotion) stamp.setValue(1);
    animation.start();
    const timers = [
      setTimeout(() => {
        setConfetti(true);
        if (!feedbackPlayed.current) {
          feedbackPlayed.current = true;
          playSoundEffect(SFX.ALL_BREEDS_UNLOCKED);
          triggerHaptic(HAPTIC.SUCCESS);
        }
      }, reduceMotion ? 0 : 500),
      setTimeout(() => triggerHaptic(HAPTIC.MEDIUM), 760),
      setTimeout(() => triggerHaptic(HAPTIC.HEAVY), 1020),
      setTimeout(() => setReady(true), reduceMotion ? 0 : 1200),
    ];
    return () => { animation.stop(); timers.forEach(clearTimeout); };
  }, [fade, stamp, reduceMotion]);
  return <Animated.View style={[styles.screen, { opacity: fade }]} accessibilityViewIsModal>
    <EndgameBreedCards names={milestone.breedNames} reduceMotion={reduceMotion} />
    <ScrollView bounces={false} contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.content}>
        <DoggyDexHeader style={styles.brand} imageStyle={styles.logo} />
        <ThemedText accessibilityRole="header" style={styles.title}>ALL BREEDS DISCOVERED!</ThemedText>
        <Animated.View style={[styles.stamp, { transform: [{ scale: reduceMotion ? 1 : stamp.interpolate({ inputRange: [0, 1], outputRange: [1.7, 1] }) }, { rotate: '-8deg' }], opacity: stamp }]}>
          <MaterialIcons name="pets" size={78} color="#8A5109" />
        </Animated.View>
        <ThemedText style={styles.message}>Every breed discovered.</ThemedText>
        <ThemedText style={styles.quote}>From your very first discovery to your very last… you found them all!</ThemedText>
        <View style={styles.collectionCard}>
          <ThemedText style={styles.count}>{milestone.totalBreeds} / {milestone.totalBreeds}</ThemedText>
          <ThemedText style={styles.caption}>BREEDS DISCOVERED</ThemedText>
          <View style={styles.rule} />
          <View style={styles.award}><MaterialIcons name="emoji-events" size={25} color="#A9660D" /><ThemedText style={styles.awardText}>All Breeds Discovered</ThemedText></View>
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => {
          if (continued.current) return;
          continued.current = true;
          onView();
        }} style={({ pressed }) => [styles.button, !ready && { opacity: 0.4 }, pressed && { transform: [{ scale: 0.98 }] }]}>
          <ThemedText style={styles.buttonText}>VIEW MY DOGGYDEX</ThemedText>
        </Pressable>
        {onContinueQuiz ? <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready}
          onPress={() => {
            if (!ready || continued.current) return;
            continued.current = true;
            onContinueQuiz();
          }} style={({ pressed }) => [styles.button, !ready && { opacity: 0.4 }, pressed && { transform: [{ scale: 0.98 }] }]}>
          <ThemedText style={styles.buttonText}>CONTINUE QUIZ</ThemedText>
        </Pressable> : null}
      </View>
    </ScrollView>
    {confetti ? <EndgameConfetti reduceMotion={reduceMotion} /> : null}
  </Animated.View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#35271C' },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  content: { width: '100%', maxWidth: 430, alignItems: 'center', gap: 18 },
  brand: { marginTop: 0 }, logo: { width: '100%', maxWidth: 300, height: 80 },
  title: { fontSize: 32, lineHeight: 38, fontWeight: '900', color: '#FFD879', textAlign: 'center' },
  stamp: { width: 134, height: 134, borderRadius: 42, borderWidth: 5, borderColor: '#FFE7AC', backgroundColor: DoggyDexTheme.colors.gold, alignItems: 'center', justifyContent: 'center', shadowColor: '#FFA51F', shadowOpacity: 0.5, shadowRadius: 26, shadowOffset: { width: 0, height: 0 }, elevation: 10 },
  message: { fontSize: 22, lineHeight: 29, fontWeight: '800', color: '#FFF6E8', textAlign: 'center' },
  quote: { fontSize: 16, lineHeight: 25, color: '#EAD7BA', textAlign: 'center', maxWidth: 345 },
  collectionCard: { width: '100%', alignItems: 'center', padding: 22, gap: 8, borderRadius: DoggyDexTheme.radii.large, backgroundColor: DoggyDexTheme.colors.card, borderWidth: 2, borderColor: DoggyDexTheme.colors.gold },
  count: { fontSize: 34, lineHeight: 40, fontWeight: '900', color: DoggyDexTheme.colors.text, fontVariant: ['tabular-nums'] },
  caption: { fontSize: 12, lineHeight: 18, fontWeight: '900', letterSpacing: 1.5, color: '#875310', textAlign: 'center' },
  rule: { width: '80%', height: 1, backgroundColor: '#E7CDA8', marginVertical: 8 },
  award: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  awardText: { flexShrink: 1, fontSize: 19, lineHeight: 26, fontWeight: '900', color: DoggyDexTheme.colors.text, textAlign: 'center' },
  button: { width: '100%', minHeight: 54, padding: 14, borderRadius: 20, backgroundColor: DoggyDexTheme.colors.primary, borderWidth: 2, borderColor: DoggyDexTheme.colors.gold, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, lineHeight: 23, fontWeight: '900', textAlign: 'center' },
});
