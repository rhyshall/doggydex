import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from './themed-text';
import { EndgameBreedCards, EndgameConfetti } from './endgame-decoration';
import { DoggyDexTheme } from '@/constants/theme';
import { HAPTIC, SFX, playSoundEffect, triggerHaptic } from '@/lib/audio-manager';

export function UltimateDogMasterCelebration({ milestone, onView, reduceMotion }) {
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState(reduceMotion ? 'final' : 'dark');
  const [skip, setSkip] = useState(false);
  const dark = useRef(new Animated.Value(0)).current;
  const impact = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const continued = useRef(false);
  const feedbackPlayed = useRef(false);
  useEffect(() => {
    const animations = [];
    const animate = (value, options) => {
      const animation = Animated.timing(value, { ...options, useNativeDriver: true });
      animations.push(animation);
      animation.start();
    };
    const finale = () => {
      setStage('final');
      animate(reveal, { toValue: 1, duration: reduceMotion ? 0 : 600, easing: Easing.out(Easing.cubic) });
      if (!feedbackPlayed.current) {
        feedbackPlayed.current = true;
        playSoundEffect(SFX.ULTIMATE_DOG_MASTER);
        triggerHaptic(HAPTIC.SUCCESS);
      }
    };
    const timers = [];
    animate(dark, { toValue: 1, duration: reduceMotion || skip ? 0 : 500 });
    if (reduceMotion || skip) finale();
    else {
      timers.push(setTimeout(() => setStage('mastered'), 550));
      timers.push(setTimeout(() => {
        setStage('stamp');
        playSoundEffect(SFX.MASTERY_STAMP);
        triggerHaptic(HAPTIC.HEAVY);
        animate(impact, { toValue: 1, duration: 230, easing: Easing.out(Easing.back(1.3)) });
      }, 1550));
      timers.push(setTimeout(() => triggerHaptic(HAPTIC.HEAVY), 1690));
      timers.push(setTimeout(() => setStage('every'), 1900));
      timers.push(setTimeout(finale, 3100));
    }
    const finaleAt = reduceMotion || skip ? 0 : 3100;
    timers.push(setTimeout(() => triggerHaptic(HAPTIC.HEAVY), finaleAt + 180));
    timers.push(setTimeout(() => triggerHaptic(HAPTIC.HEAVY), finaleAt + 440));
    timers.push(setTimeout(() => triggerHaptic(HAPTIC.SUCCESS), finaleAt + 800));
    return () => { timers.forEach(clearTimeout); animations.forEach(animation => animation.stop()); };
  }, [dark, impact, reveal, reduceMotion, skip]);

  return <Animated.View style={[styles.screen, { opacity: dark }]} accessibilityViewIsModal>
    {stage !== 'final' ? <View style={[styles.cinematic, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      {stage !== 'dark' ? <ThemedText accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.mastered}>MASTERED</ThemedText> : null}
      {stage === 'stamp' || stage === 'every' ? <Animated.View style={[styles.impact, { opacity: impact, transform: [{ scale: impact.interpolate({ inputRange: [0, 1], outputRange: [2.8, 1] }) }, { rotate: '-12deg' }] }]}><MaterialIcons name="pets" size={100} color="#FFD879" /></Animated.View> : null}
      {stage === 'every' ? <ThemedText accessibilityLiveRegion="polite" style={styles.every}>EVERY. SINGLE. BREED.</ThemedText> : null}
      <Pressable accessibilityRole="button" onPress={() => setSkip(true)} style={[styles.skip, { bottom: insets.bottom + 18 }]}><ThemedText style={styles.skipText}>Skip intro</ThemedText></Pressable>
    </View> : <>
      <EndgameBreedCards names={milestone.breedNames} prestigious reduceMotion={reduceMotion} />
      <ScrollView bounces={false} contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28 }]}>
        <Animated.View style={[styles.final, { opacity: reveal, transform: [{ translateY: reduceMotion ? 0 : reveal.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>
          <View style={styles.crownSeal}><ThemedText style={styles.crown}>👑</ThemedText></View>
          <ThemedText style={styles.eyebrow}>THE ULTIMATE DOGGYDEX HONOR</ThemedText>
          <ThemedText accessibilityRole="header" style={styles.title}>ULTIMATE{ '\n' }DOG MASTER</ThemedText>
          <ThemedText style={styles.message}>Every breed mastered.</ThemedText>
          <ThemedText style={styles.quote}>{"You've discovered them.\nYou've learned them.\nYou've mastered them all."}</ThemedText>
          <View style={styles.masterCard}>
            <ThemedText style={styles.count}>{milestone.totalBreeds} / {milestone.totalBreeds}</ThemedText>
            <ThemedText style={styles.caption}>BREEDS MASTERED</ThemedText>
            <View style={styles.rule} />
            <MaterialIcons name="emoji-events" size={30} color="#FFD879" />
            <ThemedText style={styles.achievement}>Ultimate Dog Master achieved</ThemedText>
            <ThemedText style={styles.reward}>Your gold title and crown are now on your profile.</ThemedText>
          </View>
          <Pressable accessibilityRole="button" onPress={() => {
            if (continued.current) return;
            continued.current = true;
            onView();
          }} style={({ pressed }) => [styles.button, pressed && { transform: [{ scale: 0.98 }] }]}><ThemedText style={styles.buttonText}>VIEW MASTERED DOGGYDEX</ThemedText></Pressable>
        </Animated.View>
      </ScrollView>
      <EndgameConfetti prestigious reduceMotion={reduceMotion} />
    </>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#100E0C' },
  cinematic: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 32, paddingHorizontal: 24 },
  mastered: { color: '#EAD7BA', fontSize: 36, lineHeight: 46, letterSpacing: 5, fontWeight: '900', textAlign: 'center' },
  impact: { width: 156, height: 156, borderWidth: 5, borderColor: '#FFD879', borderRadius: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#3D2D16' },
  every: { fontSize: 28, lineHeight: 38, fontWeight: '900', textAlign: 'center', color: '#FFD879' },
  skip: { position: 'absolute', minHeight: 44, paddingHorizontal: 20, justifyContent: 'center' }, skipText: { color: '#BAAC99', fontSize: 14 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  final: { width: '100%', maxWidth: 460, alignItems: 'center', gap: 16 },
  crownSeal: { width: 104, height: 104, borderRadius: 52, backgroundColor: '#33240E', borderWidth: 3, borderColor: '#FFD879', alignItems: 'center', justifyContent: 'center', shadowColor: '#FFA51F', shadowOpacity: 0.6, shadowRadius: 28, shadowOffset: { width: 0, height: 0 }, elevation: 12 },
  crown: { fontSize: 56, lineHeight: 72 },
  eyebrow: { fontSize: 11, lineHeight: 17, letterSpacing: 2, fontWeight: '800', color: '#BA9560', textAlign: 'center' },
  title: { fontSize: 40, lineHeight: 46, fontWeight: '900', color: '#FFD879', textAlign: 'center', letterSpacing: 1 },
  message: { fontSize: 21, lineHeight: 29, fontWeight: '800', color: '#FFF6E8', textAlign: 'center' },
  quote: { fontSize: 16, lineHeight: 26, color: '#D6C4A6', textAlign: 'center' },
  masterCard: { width: '100%', borderRadius: DoggyDexTheme.radii.large, padding: 22, backgroundColor: '#2B2115', borderWidth: 2, borderColor: '#FFD879', alignItems: 'center', gap: 8 },
  count: { fontSize: 36, lineHeight: 43, fontWeight: '900', color: '#FFD879', fontVariant: ['tabular-nums'] },
  caption: { fontSize: 12, lineHeight: 18, fontWeight: '900', letterSpacing: 1.5, color: '#E5C790', textAlign: 'center' },
  rule: { width: '80%', height: 1, backgroundColor: '#72582C', marginVertical: 8 },
  achievement: { fontSize: 18, lineHeight: 26, fontWeight: '900', color: '#FFE7AC', textAlign: 'center' },
  reward: { fontSize: 13, lineHeight: 20, color: '#CDBA97', textAlign: 'center' },
  button: { width: '100%', minHeight: 56, padding: 14, borderRadius: 20, backgroundColor: '#FFD879', borderWidth: 2, borderColor: '#FFF0C5', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#35230F', fontSize: 16, lineHeight: 23, fontWeight: '900', textAlign: 'center' },
});
