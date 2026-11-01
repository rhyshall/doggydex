import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { DoggyDexTheme } from '@/constants/theme';
import { playTouchSound } from '@/lib/audio-manager';
import { TutorialConceptDemo } from '@/components/tutorial-concept-demo';
import { FIRST_STREAK_MILESTONE } from '@/lib/guided-quiz-rules';

const MASCOT = require('../assets/images/username-mascot.png');
const TIPS = {
  hasSeenQuestionTutorial: { icon: 'touch-app', title: 'You’ve got this!', body: 'Pick the photo that matches this breed!' },
  hasSeenXpTutorial: { icon: 'stars', title: '+XP for every correct answer', body: 'Level up to unlock more breeds.' },
  hasSeenLivesTutorial: { icon: 'favorite', title: 'Keep an eye on your lives', body: 'A wrong answer or timeout costs a life. You start with three!', actionLabel: 'Continue' },
  hasSeenStreakTutorial: { icon: 'local-fire-department', title: 'You’re on a streak!', body: `${FIRST_STREAK_MILESTONE} correct answers in a row earns bonus XP. Keep going!` },
  hasSeenDiscoveryTutorial: { icon: 'auto-awesome', title: 'Your DoggyDex is growing!', body: 'Collect every coat to earn this breed’s trophy.' },
  hasSeenRankTutorial: { icon: 'military-tech', title: 'A new trainer rank!', body: 'You earned a new title. Nice work!' },
};

function useEntrance(visible, duration = 220) {
  const progress = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(null);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (active) setReduceMotion(value); }).catch(() => { if (active) setReduceMotion(true); });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; listener.remove(); };
  }, []);
  useEffect(() => {
    if (reduceMotion === null) return undefined;
    progress.setValue(0);
    if (!visible) return undefined;
    const animation = Animated.timing(progress, { toValue: 1, duration: reduceMotion ? 0 : duration, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [progress, reduceMotion, visible, duration]);
  return { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 0 : 10, 0] }) }] };
}

export function PlayerWelcome({ visible, username, onStart, onExplore }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const entrance = useEntrance(visible);
  if (!visible) return null;
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onExplore} statusBarTranslucent>
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={[styles.welcomeScroll, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
          <Animated.View accessibilityViewIsModal style={[styles.welcomeWrap, entrance]}>
            <Image source={MASCOT} contentFit="contain" style={styles.welcomeMascot} accessible={false} />
            <View style={styles.welcomeCard}>
              <ThemedText accessibilityRole="header" style={styles.welcomeTitle}>Welcome to DoggyDex, {username}! 🐾</ThemedText>
              <ThemedText style={[styles.welcomeBody, { minHeight: width < 360 ? 96 : 72 }]}>Try three quick practice questions and start your collection.</ThemedText>
              <Pressable accessibilityRole="button" onPress={onStart} style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}>
                <ThemedText style={styles.startLabel}>Try 3 Quick Questions</ThemedText>
                <MaterialIcons name="arrow-forward" size={20} color="#FFF" />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onExplore} hitSlop={8} style={styles.explore}>
                <ThemedText style={styles.exploreLabel}>Explore first</ThemedText>
              </Pressable>
            </View>
          </Animated.View>
        </ScrollView>
      </View>
    </Modal>
  );
}

export function GuidedTutorialComplete({ onStart }) {
  const insets = useSafeAreaInsets();
  return <Modal transparent visible animationType="fade">
    <View style={styles.backdrop}>
      <ScrollView contentContainerStyle={[styles.welcomeScroll, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
        <View style={[styles.welcomeCard, styles.completionCard]}>
          <ThemedText accessibilityRole="header" style={styles.welcomeTitle}>You’re ready! 🐾</ThemedText>
          <ThemedText style={styles.welcomeBody}>You get three lives. A wrong answer or timeout costs one. Ready?</ThemedText>
          <Pressable accessibilityRole="button" onPress={() => { playTouchSound(); onStart(); }} style={styles.startButton}>
            <ThemedText style={styles.startLabel}>Start Playing</ThemedText>
            <MaterialIcons name="arrow-forward" size={20} color="#FFF" />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  </Modal>;
}

export function getQuizTutorialTip({ flag, message, anchorBottom, viewportHeight = Infinity }) {
  const tip = message || TIPS[flag];
  if (!tip?.title?.trim() || !tip?.body?.trim() || !Number.isFinite(anchorBottom) || anchorBottom <= 0 || anchorBottom >= viewportHeight) return null;
  return tip;
}

export function QuizTutorialHint({ flag, onDismiss, message, busy = false, anchorBottom }) {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const entrance = useEntrance(message?.title || flag, message?.compact ? 160 : 220);
  const tip = getQuizTutorialTip({ flag, message, anchorBottom, viewportHeight: height });
  if (!focused || !tip) return null;
  const anchored = Number.isFinite(anchorBottom);
  const discovery = flag === 'hasSeenDiscoveryTutorial';
  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={() => { if (!busy) onDismiss(); }}>
      <View style={styles.hintHost}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[
          styles.hintScroll,
          anchored && styles.anchoredHintScroll,
          {
            paddingTop: anchored ? Math.max(insets.top + 8, anchorBottom + 10) : insets.top + 24,
            paddingBottom: insets.bottom + 16 + (anchored ? 0 : height * 0.14),
            paddingLeft: insets.left + 20,
            paddingRight: insets.right + 20,
          },
        ]}>
      <Animated.View accessibilityViewIsModal style={[styles.hint, discovery && styles.discoveryHint, entrance]}>
        <View style={styles.hintButton}>
          {!message && (discovery ? <Image source={MASCOT} contentFit="contain" style={styles.hintMascot} accessible={false} /> : <MaterialIcons name={tip.icon || 'pets'} size={24} color={DoggyDexTheme.colors.primary} />)}
          <View style={styles.hintCopy}>
            <ThemedText accessibilityLiveRegion="polite" style={[styles.hintTitle, tip.compact && styles.compactTitle]}>{tip.title}</ThemedText>
            <ThemedText style={styles.hintBody}>{tip.body}</ThemedText>
            {tip.demo ? <TutorialConceptDemo key={tip.demo} kind={tip.demo} /> : null}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={() => { playTouchSound(); onDismiss(); }} style={({ pressed }) => [styles.hintAction, tip.compact && !tip.demo && styles.compactAction, busy && styles.hintActionBusy, pressed && styles.pressed]}>
              <ThemedText style={[styles.hintContinue, tip.compact && !tip.demo && styles.compactActionText]}>{busy ? 'Saving...' : tip.actionLabel || 'Got it'}</ThemedText>
              {!busy ? <MaterialIcons name="arrow-forward" size={18} color={tip.compact && !tip.demo ? DoggyDexTheme.colors.primary : '#FFFFFF'} accessible={false} /> : null}
            </Pressable>
          </View>
        </View>
      </Animated.View>
        </ScrollView>
      </View>
    </Modal>
  );
}

export const onboardingStyles = StyleSheet.create({
  livesHighlight: { position: 'absolute', top: -5, bottom: -5, left: -5, right: -5, borderRadius: 16, borderWidth: 2, borderColor: DoggyDexTheme.colors.primary },
});

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(35,24,16,0.42)' },
  welcomeScroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20 },
  welcomeWrap: { width: '100%', maxWidth: 420, alignSelf: 'center', paddingTop: 94 },
  welcomeMascot: { width: 116, height: 116, position: 'absolute', top: 0, alignSelf: 'center', zIndex: 1 },
  welcomeCard: { backgroundColor: DoggyDexTheme.colors.card, borderWidth: 1, borderColor: '#EBC79F', borderRadius: 30, paddingHorizontal: 24, paddingTop: 30, paddingBottom: 16, ...DoggyDexTheme.shadow },
  completionCard: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  welcomeTitle: { color: '#64371F', fontSize: 25, lineHeight: 31, fontWeight: '800', textAlign: 'center' },
  welcomeBody: { color: DoggyDexTheme.colors.textSecondary, fontSize: 16, lineHeight: 24, marginTop: 14, marginBottom: 24, textAlign: 'center' },
  startButton: { backgroundColor: '#D95A08', borderRadius: 16, minHeight: 54, padding: 14, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' },
  startLabel: { color: '#FFF', fontSize: 17, lineHeight: 23, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  pressed: { opacity: 0.85 },
  explore: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 5 },
  exploreLabel: { fontSize: 15, color: '#795337', fontWeight: '600' },
  hintHost: { flex: 1, backgroundColor: 'transparent' },
  hintScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  anchoredHintScroll: { justifyContent: 'flex-start' },
  hint: { width: '100%', maxWidth: 340, backgroundColor: DoggyDexTheme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: '#EBC79F', ...DoggyDexTheme.shadow },
  discoveryHint: { borderColor: DoggyDexTheme.colors.gold, borderWidth: 2 },
  hintButton: { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  hintMascot: { width: 52, height: 58 },
  hintCopy: { flex: 1, minWidth: 0 },
  hintTitle: { color: '#64371F', fontSize: 18, lineHeight: 23, fontWeight: '800' },
  compactTitle: { fontSize: 16, lineHeight: 21 },
  compactAction: { alignSelf: 'flex-end', backgroundColor: 'transparent', marginTop: 4, minHeight: 44, paddingVertical: 6, paddingHorizontal: 4 },
  compactActionText: { color: DoggyDexTheme.colors.primary, fontSize: 14, lineHeight: 20 },
  hintBody: { color: DoggyDexTheme.colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 4 },
  hintAction: { alignSelf: 'stretch', backgroundColor: '#D95A08', borderRadius: 14, minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, marginTop: 12, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  hintActionBusy: { opacity: 0.65 },
  hintContinue: { color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
});
