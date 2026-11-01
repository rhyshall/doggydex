import { ThemedText } from '@/components/themed-text';
import { StreakBadge } from '@/components/streak-reward-content';
import { DoggyDexTheme } from '@/constants/theme';
import { HAPTIC, playTouchSound, triggerHaptic } from '@/lib/audio-manager';
import { FIRST_STREAK_MILESTONE } from '@/lib/guided-quiz-rules';
import { getStreakBonusXP } from '@/lib/progression-rules';
import { XP_REWARDS } from '@/lib/progression-store';
import unlockLevels from '@/data/breed-unlock-levels.json';
import { MaterialIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';

// Illustrations only: never mutate quiz state, XP, discoveries or player lives.
export function TutorialConceptDemo({ kind }) {
  const [step, setStep] = useState(0);
  const [seconds, setSeconds] = useState(3);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running || seconds === 0) return undefined;
    const timeout = setTimeout(() => {
      setSeconds(seconds - 1);
      if (seconds === 1) setRunning(false);
    }, 1000);
    return () => clearTimeout(timeout);
  }, [running, seconds]);
  const action = (label, onPress, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={() => { playTouchSound(); onPress(); }} style={({ pressed }) => [styles.action, pressed && { opacity: 0.65 }]}>
      <ThemedText style={styles.actionText}>{label}</ThemedText>
    </Pressable>
  );
  const hearts = (lost) => <View accessible accessibilityLabel={`${lost ? 2 : 3} of 3 example lives remaining`} style={styles.row}>
    {[0, 1, 2].map((index) => <MaterialIcons key={index} name={lost && index === 2 ? 'favorite-border' : 'favorite'} size={25} color={lost && index === 2 ? DoggyDexTheme.colors.textMuted : DoggyDexTheme.colors.error} />)}
  </View>;
  return <View style={[styles.panel, kind === 'streak' && styles.streakPanel]}>
    {kind !== 'streak' ? <ThemedText style={styles.example}>PRACTICE EXAMPLE · NOT SAVED</ThemedText> : null}
    {kind === 'lives' ? <>
      {hearts(step > 0)}
      <ThemedText accessibilityLiveRegion="polite" style={styles.caption}>{step ? 'Wrong answer: one heart lost, streak reset.' : 'Start each real quiz with three lives.'}</ThemedText>
      {action(step ? 'Reset example' : 'Try a wrong answer', () => setStep(step ? 0 : 1))}
    </> : null}
    {kind === 'timer' ? <>
      <View style={styles.row}><MaterialIcons name="timer" size={24} color={seconds ? DoggyDexTheme.colors.primary : DoggyDexTheme.colors.error} /><ThemedText accessibilityLiveRegion="polite" style={styles.number}>{seconds}s</ThemedText></View>
      {hearts(seconds === 0)}
      <ThemedText style={styles.caption}>{seconds === 0 ? 'Time’s up: one heart lost, streak reset.' : 'A shortened countdown to show a timeout.'}</ThemedText>
      {action(running ? 'Counting down…' : seconds === 0 ? 'Replay countdown' : 'Start example timer', () => { setSeconds(3); setRunning(true); }, running)}
    </> : null}
    {kind === 'xp' ? <XpTutorialExample /> : null}
    {kind === 'coats' ? <CoatTutorialExample /> : null}
    {kind === 'streak' ? <>
      <StreakTutorialExample />
      <ThemedText style={styles.note}>Wrong answers reset your streak.</ThemedText>
    </> : null}
    {kind === 'collection' ? <>
      {[
        ['lock-outline', '??? · Locked'], ['auto-awesome', '??? · Ready to Discover'],
        ['pets', 'Discovered · collect remaining coats'], ['emoji-events', 'COMPLETE · every coat collected'],
      ].map(([icon, label]) => <View key={icon} style={styles.stateRow}><MaterialIcons name={icon} size={21} color={DoggyDexTheme.colors.primary} /><ThemedText style={styles.stateLabel}>{label}</ThemedText></View>)}
      <ThemedText style={styles.note}>All includes mystery breeds. Completed shows breeds with every coat collected.</ThemedText>
    </> : null}
  </View>;
}

export function StreakTutorialExample() {
  const [reward, setReward] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(null);
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) setReduceMotion(value);
    }).catch(() => { if (active) setReduceMotion(true); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (reduceMotion === null) return undefined;
    if (reduceMotion) { setReward(true); return undefined; }
    const timer = setTimeout(() => setReward(true), 350);
    return () => clearTimeout(timer);
  }, [reduceMotion]);
  useEffect(() => {
    if (!reward) return undefined;
    if (reduceMotion) { pop.setValue(1); return undefined; }
    const animation = Animated.timing(pop, { toValue: 1, duration: 300, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [reward, reduceMotion, pop]);
  return <View accessibilityLiveRegion="polite" style={[styles.streakPreview, styles.streakDemo]}>
    <Animated.View style={{ maxWidth: '100%', transform: [{ scale: reward && !reduceMotion ? pop.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0.94, 1.06, 1] }) : 1 }] }}>
      <StreakBadge streak={FIRST_STREAK_MILESTONE - (reward ? 0 : 1)} width={190}
        caption={reward ? `+${getStreakBonusXP(FIRST_STREAK_MILESTONE)} Bonus XP!` : null} />
    </Animated.View>
  </View>;
}

export function CoatTutorialExample() {
  const [count, setCount] = useState(1);
  const [phase, setPhase] = useState('ready');
  const [reduceMotion, setReduceMotion] = useState(true);
  const busy = useRef(false);
  const slots = useRef([new Animated.Value(1), new Animated.Value(0), new Animated.Value(0)]).current;
  const trophy = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (phase !== 'collecting' && phase !== 'celebrating') return undefined;
    let active = true;
    const value = phase === 'collecting' ? slots[count - 1] : trophy;
    const finish = () => {
      if (!active) return;
      if (phase === 'collecting') triggerHaptic(HAPTIC.LIGHT);
      const next = phase === 'collecting' ? (count === 3 ? 'celebrating' : 'ready') : 'complete';
      busy.current = next === 'celebrating';
      setPhase(next);
    };
    if (reduceMotion) { value.setValue(1); finish(); return undefined; }
    const animation = Animated.spring(value, { toValue: 1, friction: 7, tension: 150, useNativeDriver: true });
    animation.start(({ finished }) => { if (finished) finish(); });
    return () => { active = false; animation.stop(); };
  }, [count, phase, reduceMotion, slots, trophy]);
  const complete = phase === 'celebrating' || phase === 'complete';
  function collect() {
    if (busy.current) return;
    playTouchSound();
    if (phase === 'complete') {
      slots.forEach((value, index) => value.setValue(index === 0 ? 1 : 0));
      trophy.setValue(0); setCount(1); setPhase('ready');
      return;
    }
    if (count >= 3) return;
    busy.current = true;
    setCount(count + 1); setPhase('collecting');
  }
  return <View style={styles.coatExample}>
    <View style={styles.row}>
      {slots.map((value, index) => <View key={index} accessible accessibilityLabel={`Example coat ${index + 1}: ${index < count ? 'collected' : 'locked'}`} style={styles.coatSlot}>
        <Animated.View style={[styles.coatLayer, { opacity: value.interpolate({ inputRange: [0, 1], outputRange: [1, 0], extrapolate: 'clamp' }), transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) }] }]}><MaterialIcons name="lock-outline" size={25} color={DoggyDexTheme.colors.textMuted} /></Animated.View>
        <Animated.View style={[styles.coatStamp, { opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1.35, 1] }) }, { rotate: '-10deg' }] }]}><MaterialIcons name="pets" size={30} color={DoggyDexTheme.colors.primary} /></Animated.View>
      </View>)}
    </View>
    {complete ? <Animated.View accessibilityLiveRegion="polite" style={[styles.row, { opacity: trophy.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: trophy.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}><MaterialIcons name="emoji-events" size={28} color={DoggyDexTheme.colors.gold} /><ThemedText style={styles.unlockTitle}>Breed Complete!</ThemedText></Animated.View> : null}
    <ThemedText accessibilityLiveRegion="polite" style={complete ? styles.note : styles.caption}>{count} / 3 coats collected</ThemedText>
    <Pressable accessibilityRole="button" disabled={phase === 'collecting' || phase === 'celebrating'} accessibilityState={{ disabled: phase === 'collecting' || phase === 'celebrating' }} onPress={collect} style={({ pressed }) => [styles.textAction, (pressed || busy.current) && { opacity: 0.5 }]}><ThemedText style={styles.actionText}>{phase === 'complete' ? '↻ Reset example' : complete ? 'Completing…' : 'Collect another coat'}</ThemedText></Pressable>
  </View>;
}

export function XpTutorialExample() {
  const [phase, setPhase] = useState('xp');
  const [reduceMotion, setReduceMotion] = useState(true);
  const busy = useRef(false);
  const hapticPlayed = useRef(false);
  const fill = useRef(new Animated.Value(0)).current;
  const opening = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const nextTierLevel = [...new Set(unlockLevels)].sort((a, b) => a - b)[1];
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);

  // Each phase commits its visual state before the next animation starts.
  useEffect(() => {
    const stages = { filling: [fill, 'level'], level: [opening, 'unlock'], unlock: [pop, 'done'] };
    const stage = stages[phase];
    if (!stage) return undefined;
    let active = true;
    if (phase === 'unlock' && !hapticPlayed.current) {
      hapticPlayed.current = true;
      triggerHaptic(HAPTIC.LIGHT);
    }
    const [value, next] = stage;
    if (reduceMotion) { value.setValue(1); setPhase(next); return undefined; }
    const animation = phase === 'unlock'
      ? Animated.spring(value, { toValue: 1, friction: 6, tension: 110, useNativeDriver: true })
      : Animated.timing(value, { toValue: 1, duration: phase === 'filling' ? 400 : 220, useNativeDriver: phase !== 'filling' });
    animation.start(({ finished }) => { if (active && finished) setPhase(next); });
    return () => { active = false; animation.stop(); };
  }, [phase, reduceMotion, fill, opening, pop]);

  function toggleExample() {
    if (phase !== 'xp' && phase !== 'done') return;
    if (phase === 'xp' && busy.current) return;
    playTouchSound();
    if (phase === 'xp') { busy.current = true; setPhase('filling'); return; }
    busy.current = false;
    hapticPlayed.current = false;
    [fill, opening, pop].forEach(value => value.setValue(0));
    setPhase('xp');
  }
  const showLevel = ['level', 'unlock', 'done'].includes(phase);
  const showUnlock = phase === 'unlock' || phase === 'done';
  return <View style={styles.xpExample}>
    <View style={styles.row}>
      {showLevel ? <>
        <View style={styles.lock} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={[styles.lockLayer, { opacity: opening.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}><MaterialIcons name="lock-outline" size={28} color={DoggyDexTheme.colors.primary} /></Animated.View>
          <Animated.View style={[styles.lockLayer, { opacity: opening, transform: [{ translateY: opening.interpolate({ inputRange: [0, 1], outputRange: [2, -2] }) }, { rotate: opening.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '0deg'] }) }] }]}><MaterialIcons name="lock-open" size={28} color={DoggyDexTheme.colors.primary} /></Animated.View>
        </View>
        <ThemedText style={styles.xpLevel}>Level {nextTierLevel}</ThemedText>
      </> : <><MaterialIcons name="stars" size={28} color={DoggyDexTheme.colors.primary} /><ThemedText style={styles.xpLevel}>+{XP_REWARDS.CORRECT_ANSWER} XP</ThemedText></>}
    </View>
    <View accessibilityRole="progressbar" accessibilityLabel="Example XP progress" accessibilityValue={{ min: 0, max: 100, now: showLevel ? 100 : 45 }} style={[styles.track, styles.xpTrack]}><Animated.View style={[styles.fill, { width: fill.interpolate({ inputRange: [0, 1], outputRange: ['45%', '100%'] }) }]} /></View>
    {!showLevel ? <View style={{ gap: 4 }}><ThemedText style={styles.note}>Level {nextTierLevel - 1} → Level {nextTierLevel}</ThemedText><ThemedText style={styles.caption}>Earn XP to reach the next level.</ThemedText></View> : null}
    {showUnlock ? <Animated.View accessibilityLiveRegion="polite" style={{ gap: 4, opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }}>
      <ThemedText style={styles.unlockTitle}>🎉 Tier 2 unlocked!</ThemedText>
      <ThemedText style={styles.unlockCopy}>New Tier 2 breeds are now ready to discover.</ThemedText>
    </Animated.View> : null}
    {phase === 'xp' || phase === 'done' ? <Pressable accessibilityRole="button" onPress={toggleExample} style={({ pressed }) => [styles.textAction, pressed && { opacity: 0.65 }]}><ThemedText style={styles.actionText}>{phase === 'done' ? '↻ Reset example' : 'See a tier unlock →'}</ThemedText></Pressable> : <View style={{ height: 44 }} />}
  </View>;
}

const styles = StyleSheet.create({
  panel: { marginTop: 12, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: DoggyDexTheme.colors.border, backgroundColor: DoggyDexTheme.colors.surface, gap: 8 },
  streakPanel: { paddingVertical: 6, gap: 6 },
  example: { fontSize: 9, lineHeight: 13, fontWeight: '700', color: DoggyDexTheme.colors.textMuted, textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 7 },
  number: { fontSize: 21, lineHeight: 27, fontWeight: '900', color: DoggyDexTheme.colors.primary, textAlign: 'center', flexShrink: 1 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: DoggyDexTheme.colors.text, textAlign: 'center', flexShrink: 1 },
  note: { fontSize: 11, lineHeight: 16, color: DoggyDexTheme.colors.textSecondary, textAlign: 'center' },
  action: { minHeight: 44, justifyContent: 'center', alignItems: 'center', padding: 8, borderWidth: 1, borderColor: DoggyDexTheme.colors.gold, borderRadius: 10, backgroundColor: DoggyDexTheme.colors.card },
  actionText: { fontSize: 13, lineHeight: 18, fontWeight: '800', color: '#9B4E24', textAlign: 'center' },
  track: { height: 5, backgroundColor: DoggyDexTheme.colors.border, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: DoggyDexTheme.colors.primary },
  xpExample: { gap: 10 },
  streakPreview: { width: 190, maxWidth: '100%', alignSelf: 'center', alignItems: 'center', gap: 6, paddingVertical: 2 },
  streakDemo: { minHeight: 107, justifyContent: 'center' },
  xpLevel: { fontSize: 28, lineHeight: 34, fontWeight: '900', color: DoggyDexTheme.colors.primary },
  xpTrack: { height: 8, borderRadius: 4 },
  lock: { width: 32, height: 34 },
  lockLayer: { position: 'absolute', top: 3, left: 2 },
  unlockTitle: { fontSize: 18, lineHeight: 24, fontWeight: '900', color: DoggyDexTheme.colors.primary, textAlign: 'center' },
  unlockCopy: { fontSize: 13, lineHeight: 18, color: DoggyDexTheme.colors.textSecondary, textAlign: 'center' },
  textAction: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  coatExample: { gap: 12, paddingTop: 4 },
  coatSlot: { width: 58, height: 62, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3EADD', borderWidth: 1, borderColor: DoggyDexTheme.colors.border },
  coatLayer: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  coatStamp: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, borderWidth: 2, borderColor: DoggyDexTheme.colors.primary, backgroundColor: '#FFF1D6' },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  stateLabel: { flex: 1, fontSize: 12, lineHeight: 18, color: DoggyDexTheme.colors.text },
});
