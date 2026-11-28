import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ThemedText } from './themed-text';
import { CelebrationConfetti } from './celebration-confetti';
import { DoggyDexTheme } from '@/constants/theme';
import { TRAINER_CLASS_PRESENTATION } from '@/lib/trainer-class-presentation';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { playSoundEffect, playTouchSound, SFX } from '@/lib/audio-manager';

const CLASSES = ['companion', 'sleuth', 'adventurer'];
export function TrainerPathGraduation({ trainerClass, busy, onContinue }) {
  const originalClass = CLASSES.includes(trainerClass) ? trainerClass : 'companion';
  const theme = TRAINER_CLASS_PRESENTATION[originalClass];
  const reduced = useReducedMotion();
  const entrance = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const lights = useRef(CLASSES.map(() => new Animated.Value(1))).current;
  const sounded = useRef(false);
  useEffect(() => {
    if (sounded.current) return;
    sounded.current = true;
    // Shared playback honors sound settings and plays the graduation cue once.
    playSoundEffect(SFX.GRADUATION);
  }, []);
  useEffect(() => {
    if (reduced === null) return;
    entrance.setValue(reduced ? 1 : 0);
    glow.setValue(0);
    lights.forEach(value => value.setValue(reduced ? 1 : 0));
    if (reduced) return;
    const order = [originalClass, ...CLASSES.filter(cls => cls !== originalClass)];
    const animation = Animated.parallel([
      Animated.timing(entrance, { toValue: 1, duration: 500, easing: Easing.out(Easing.back(1.1)), useNativeDriver: true }),
      Animated.sequence([
        Animated.delay(350),
        ...[1, 0, 1, 0].map(toValue => Animated.timing(glow, { toValue, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true })),
      ]),
      Animated.sequence([
        Animated.delay(600),
        ...order.flatMap(cls => [Animated.timing(lights[CLASSES.indexOf(cls)], { toValue: 1, duration: 450, useNativeDriver: true }), Animated.delay(300)]),
      ]),
    ]);
    animation.start();
    return () => animation.stop();
  }, [entrance, glow, lights, originalClass, reduced]);
  return <Animated.View style={[styles.content, { opacity: entrance, transform: [{ scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }]}>
    <View style={styles.badgeArea}>
      <Animated.View pointerEvents="none" style={[styles.glow, { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0.38] }), transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] }) }] }]} />
      <View accessible accessibilityLabel="Golden paw graduation badge" style={styles.badge}><MaterialIcons name="pets" size={54} color="#B88624" /><View style={styles.cap}><MaterialIcons name="school" size={23} color="#8C651E" /></View></View>
      <View pointerEvents="none" style={styles.confetti}><CelebrationConfetti colors={[theme.accent, theme.border]} reduceMotion={reduced !== false} /></View>
    </View>
    <ThemedText accessibilityRole="header" style={styles.title}>{'\uD83C\uDF93 Trainer Graduated!'}</ThemedText>
    <ThemedText style={[styles.subtitle, { color: theme.accent }]}>{theme.name} Training Complete!</ThemedText>
    <ThemedText style={styles.description}>You&apos;ve completed your class-specific training!</ThemedText>
    <ThemedText style={styles.closing}>Your journey expands! Discover breeds from all three trainer classes.</ThemedText>
    <View style={styles.classes}>
      {CLASSES.map((cls, index) => {
        const color = TRAINER_CLASS_PRESENTATION[cls];
        return <View key={cls} style={styles.classItem}>
          <Animated.View style={[styles.classPaw, { backgroundColor: color.selectedTint, borderColor: color.border, opacity: lights[index].interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }), transform: [{ scale: lights[index].interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) }] }]}><MaterialIcons name="pets" size={27} color={color.accent} /></Animated.View>
          <ThemedText style={[styles.classLabel, { color: color.accent }]}>{color.name}</ThemedText>
        </View>;
      })}
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => { playTouchSound(); onContinue(); }} style={({ pressed }) => [styles.button, (pressed || busy) && { opacity: 0.75 }]}>
      <ThemedText style={styles.buttonText}>{busy ? 'Saving...' : 'Continue Adventure'}</ThemedText>
    </Pressable>
  </Animated.View>;
}
const styles = StyleSheet.create({
  content: { alignItems: 'center', gap: 12, paddingVertical: 10 },
  badgeArea: { width: 136, height: 136, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  glow: { position: 'absolute', width: 124, height: 124, borderRadius: 62, backgroundColor: '#F4CE72' },
  badge: { width: 102, height: 102, borderRadius: 51, backgroundColor: '#FFF0C2', borderWidth: 2, borderColor: '#D6AF57', alignItems: 'center', justifyContent: 'center' },
  cap: { position: 'absolute', bottom: -4, right: -2, padding: 5, borderRadius: 18, backgroundColor: '#FFF8E5', borderWidth: 1, borderColor: '#D6AF57' },
  confetti: { position: 'absolute', width: 136, height: 136, transform: [{ scale: 0.6 }] },
  title: { fontSize: 26, lineHeight: 34, fontWeight: '900', textAlign: 'center', color: '#493526' },
  subtitle: { fontSize: 17, lineHeight: 24, fontWeight: '800', textAlign: 'center' },
  description: { fontSize: 15, lineHeight: 23, textAlign: 'center', color: '#493526' },
  closing: { fontSize: 14, lineHeight: 22, textAlign: 'center', color: '#67574A', maxWidth: 350 },
  classes: { flexDirection: 'row', width: '100%', marginVertical: 8 },
  classItem: { flex: 1, alignItems: 'center', gap: 7 },
  classPaw: { width: 51, height: 51, borderRadius: 26, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  classLabel: { fontSize: 11, lineHeight: 17, fontWeight: '700' },
  button: { minHeight: 50, justifyContent: 'center', padding: 14, borderRadius: 16, backgroundColor: DoggyDexTheme.colors.primary, width: '100%' },
  buttonText: { color: '#FFFFFF', fontWeight: '800', textAlign: 'center', fontSize: 16 },
});
