import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from './themed-text';
import { CelebrationConfetti } from './celebration-confetti';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { TRAINER_CLASS_PRESENTATION } from '@/lib/trainer-class-presentation';
import { playSoundEffect, triggerHaptic, SFX, HAPTIC } from '@/lib/audio-manager';

const GOLD = '#E7C66C';
export function LegendaryDiscoveryCelebration({ breed, imageSource, trainerClass, onContinue }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = height < 700;
  const size = Math.max(132, Math.min(width - 64, (height - insets.top - insets.bottom) * (compact ? .29 : .39), 340));
  const style = TRAINER_CLASS_PRESENTATION[trainerClass];
  const progress = useRef(new Animated.Value(0)).current;
  const animation = useRef(null), timers = useRef([]), finished = useRef(false), sounded = useRef(false);
  const [ready, setReady] = useState(false), [particles, setParticles] = useState(false);
  const feedback = useCallback(() => {
    if (sounded.current) return;
    sounded.current = true;
    playSoundEffect(SFX.LEGENDARY_UNLOCK);
    triggerHaptic(HAPTIC.SUCCESS);
  }, []);
  const settle = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    timers.current.forEach(clearTimeout);
    animation.current?.stop();
    progress.setValue(1); setReady(true); setParticles(false); feedback();
    AccessibilityInfo.announceForAccessibility(`Legendary discovery! ${breed.name}. ${style.name}.`);
  }, [breed.name, style.name, progress, feedback]);
  useEffect(() => {
    if (reduced === null || finished.current) return;
    if (reduced) { settle(); return; }
    timers.current = [setTimeout(() => setParticles(true), 850), setTimeout(feedback, 1300)];
    animation.current = Animated.timing(progress, { toValue: 1, duration: 2000, easing: Easing.linear, useNativeDriver: true });
    animation.current.start(({ finished: completed }) => { if (completed) settle(); });
    return () => { timers.current.forEach(clearTimeout); animation.current?.stop(); };
  }, [reduced, progress, feedback, settle]);
  const interpolate = (inputRange, outputRange) => progress.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const identityOpacity = interpolate([0, .65, .85, 1], [0, 0, 1, 1]);
  return <View accessibilityViewIsModal style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) }]}>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#090A10', opacity: interpolate([0, .25, 1], [0, .85, 1]) }]} />
    <ScrollView contentContainerStyle={[styles.content, compact && { paddingVertical: 4 }]} bounces={false}>
      <ThemedText accessibilityRole="header" style={styles.heading}>LEGENDARY DISCOVERY</ThemedText>
      <ThemedText style={[styles.title, compact && { fontSize: 22, lineHeight: 28, marginTop: 6 }]}>A Legend Has Awakened!</ThemedText>
      <View style={[styles.stage, { width: size + (compact ? 24 : 48), height: size + (compact ? 24 : 48), marginVertical: compact ? 4 : 8 }]}>
        <Animated.View pointerEvents="none" style={[styles.glow, { opacity: interpolate([0, .25, .65, 1], [.1, .85, 1, .65]) }]}>
          <Svg width="100%" height="100%" viewBox="0 0 400 400"><Defs><RadialGradient id="legendaryGold"><Stop offset="0" stopColor={GOLD} stopOpacity=".5" /><Stop offset="1" stopColor={GOLD} stopOpacity="0" /></RadialGradient></Defs><Circle cx="200" cy="200" r="200" fill="url(#legendaryGold)" /></Svg>
        </Animated.View>
        <Animated.View style={{ width: size, height: size, transform: [{ scale: interpolate([0, .25, .5, .65, 1], [.9, 1, 1.045, 1, 1]) }] }}>
          <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.card, styles.back, { transform: [{ perspective: 1000 }, { rotateY: interpolate([0, .25, .65, 1], ['0deg', '0deg', '180deg', '180deg']) }] }]}>
            <View style={[styles.backFrame, { borderColor: style.accent }]}><MaterialCommunityIcons name="crown" color={GOLD} size={66} /><ThemedText style={styles.backLabel}>DOGGYDEX</ThemedText><ThemedText style={styles.backSmall}>LEGENDARY</ThemedText></View>
          </Animated.View>
          <Animated.View style={[styles.card, { transform: [{ perspective: 1000 }, { rotateY: interpolate([0, .25, .65, 1], ['-180deg', '-180deg', '0deg', '0deg']) }] }]}>
            <Image source={imageSource} accessibilityLabel={breed.name} style={styles.photo} contentFit="cover" transition={0} priority="high" />
          </Animated.View>
        </Animated.View>
        {particles && reduced === false ? <CelebrationConfetti colors={[GOLD, '#FFF0B8', '#B98B39']} /> : null}
      </View>
      <Animated.View style={[styles.identity, compact && { gap: 8 }, { opacity: identityOpacity, transform: [{ translateY: interpolate([0, .65, .85, 1], [12, 12, 0, 0]) }] }]}>
        <ThemedText style={[styles.name, compact && { fontSize: 22, lineHeight: 28 }]}>{breed.name}</ThemedText>
        <Animated.View style={[styles.badge, { borderColor: style.accent, opacity: interpolate([0, .7, .95, 1], [0, 0, 1, 1]) }]}>
          <MaterialCommunityIcons name="crown" size={21} color={GOLD} />
          <ThemedText style={styles.badgeText}>LEGENDARY • {style.name.toUpperCase()}</ThemedText>
        </Animated.View>
        <ThemedText style={styles.subtitle}>An extraordinary breed has joined your DoggyDex!</ThemedText>
      </Animated.View>
    </ScrollView>
    {!ready ? <Pressable accessibilityRole="button" accessibilityLabel="Skip reveal animation" onPress={settle} style={StyleSheet.absoluteFill} /> : null}
    <View style={styles.footer}>
      <ThemedText style={styles.hint}>{ready ? 'A discovery worth remembering.' : 'Tap anywhere to reveal'}</ThemedText>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={onContinue} style={({ pressed }) => [styles.continue, { opacity: !ready ? .35 : pressed ? .8 : 1 }]}>
        <ThemedText style={styles.continueText}>Continue</ThemedText>
      </Pressable>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#17151B' },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  heading: { color: GOLD, fontSize: 13, lineHeight: 20, letterSpacing: 3, fontWeight: '800', textAlign: 'center' },
  title: { color: '#FFF5D9', fontSize: 27, lineHeight: 34, fontWeight: '800', textAlign: 'center', marginTop: 9 },
  stage: { alignItems: 'center', justifyContent: 'center', marginVertical: 8 },
  glow: { position: 'absolute', width: '150%', height: '150%' },
  card: { ...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: GOLD, borderRadius: 23, padding: 5, backgroundColor: '#26202A', backfaceVisibility: 'hidden', shadowColor: GOLD, shadowOpacity: .25, shadowRadius: 18, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  back: { alignItems: 'center', justifyContent: 'center' },
  backFrame: { alignSelf: 'stretch', flex: 1, margin: 8, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 8 },
  backLabel: { color: GOLD, letterSpacing: 4, fontSize: 18, fontWeight: '800' },
  backSmall: { color: '#D2BA87', fontSize: 10, letterSpacing: 4 },
  photo: { width: '100%', height: '100%', borderRadius: 16 },
  identity: { alignItems: 'center', gap: 12, maxWidth: 430 },
  name: { color: '#FFF6DF', fontSize: 26, lineHeight: 33, textAlign: 'center', fontWeight: '800' },
  badge: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderRadius: 24, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: '#242029' },
  badgeText: { color: GOLD, fontSize: 11, lineHeight: 17, letterSpacing: .7, fontWeight: '800', flexShrink: 1 },
  subtitle: { color: '#D8CEBC', fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 310 },
  footer: { paddingHorizontal: 28, alignItems: 'center', gap: 8, paddingTop: 8 },
  hint: { color: '#B6A78B', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  continue: { width: '100%', maxWidth: 400, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD, borderRadius: 18, minHeight: 54, padding: 14 },
  continueText: { color: '#262015', fontSize: 17, lineHeight: 24, fontWeight: '800' },
});
